import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";

/**
 * Model: Claude Haiku 5.5 (Dev's choice, for the lowest spend) unless REDLOCK_MODEL says
 * otherwise (e.g. claude-sonnet-5-5 or claude-opus-5-5 for stronger answers). Models that
 * support it get the server-side refusal fallback; Haiku 5.5 has none, so a declined
 * request surfaces as an error.
 */
export const MODEL = process.env.REDLOCK_MODEL?.trim() || "claude-haiku-5-5";
const FALLBACK_OK = /^claude-(opus-5|opus-5-5|sonnet-5-5|fable-5-[12])$/.test(MODEL);
const fallbackParams = FALLBACK_OK ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {};

/** USD per million tokens [input, output]; web search is $10 per 1,000 searches. */
const PRICES: Record<string, [number, number]> = {
  "claude-opus-5-5": [4, 20],
  "claude-sonnet-5-5": [2, 10],
  "claude-haiku-5-5": [0.1, 0.5],
};
const SEARCH_USD = 0.01;

export const aiEnabled = () => Boolean(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN);

let client: Anthropic | null = null;
const getClient = () => (client ??= new Anthropic({ timeout: 280_000, maxRetries: 1 }));

type Effort = "low" | "medium" | "high" | "xhigh";

/* ───────────── spend meter ───────────── */

export type Usage = { calls: number; inTok: number; outTok: number; searches: number; usd: number };

export class Meter {
  u: Usage = { calls: 0, inTok: 0, outTok: 0, searches: 0, usd: 0 };
  add(model: string, usage: Anthropic.Beta.Messages.BetaUsage | undefined) {
    if (!usage) return;
    const [pin, pout] = PRICES[model] ?? PRICES[MODEL] ?? PRICES["claude-opus-5-5"];
    const cacheRead = usage.cache_read_input_tokens ?? 0;
    const cacheWrite = usage.cache_creation_input_tokens ?? 0;
    const inTok = (usage.input_tokens ?? 0) + cacheRead + cacheWrite;
    const searches = usage.server_tool_use?.web_search_requests ?? 0;
    this.u.calls++;
    this.u.inTok += inTok;
    this.u.outTok += usage.output_tokens ?? 0;
    this.u.searches += searches;
    this.u.usd += ((usage.input_tokens ?? 0) * pin + cacheRead * pin * 0.1 + cacheWrite * pin * 1.25 + (usage.output_tokens ?? 0) * pout) / 1e6 + searches * SEARCH_USD;
  }
}

/* ───────────── calls ───────────── */

/** One structured call: Claude must answer in the shape of `schema`. */
export async function claudeJSON<T extends z.ZodType>(opts: {
  system: string;
  user: string;
  images?: { media_type: "image/jpeg" | "image/png" | "image/webp"; data: string }[];
  schema: T;
  meter: Meter;
  effort?: Effort;
  maxTokens?: number;
}): Promise<z.infer<T>> {
  const stream = getClient().beta.messages.stream({
    model: MODEL,
    max_tokens: opts.maxTokens ?? 32000,
    ...fallbackParams,
    output_config: { effort: opts.effort ?? "low", format: betaZodOutputFormat(opts.schema) },
    system: opts.system,
    messages: [{
      role: "user",
      content: [
        ...(opts.images ?? []).map((img) => ({ type: "image" as const, source: { type: "base64" as const, media_type: img.media_type, data: img.data } })),
        { type: "text" as const, text: opts.user },
      ],
    }],
  });
  const res = await stream.finalMessage();
  opts.meter.add(res.model, res.usage);
  if (res.stop_reason === "refusal") throw new Error("Claude declined this request.");
  if (res.stop_reason === "max_tokens") throw new Error("Answer was too long and got cut off. Ask for fewer items.");
  const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
  return opts.schema.parse(JSON.parse(text));
}

export type StreamEvent =
  | { t: "text"; v: string }
  | { t: "status"; v: string }
  | { t: "source"; title: string; url: string };

const webTools = (searches: number, fetches: number) => {
  const tools: Anthropic.Beta.Messages.BetaToolUnion[] = [];
  if (searches > 0) tools.push({ type: "web_search_20260318", name: "web_search", max_uses: searches });
  // Each fetched page is capped so one long PDF can't eat the budget.
  if (fetches > 0) tools.push({ type: "web_fetch_20260318", name: "web_fetch", max_uses: fetches, max_content_tokens: 6000 });
  return tools;
};

/**
 * Streaming call with optional web search / fetch. Relays text deltas and tool
 * activity through `emit`, resumes `pause_turn` (server tool loop limit), and
 * returns the full text plus the sources it saw.
 */
export async function claudeStream(opts: {
  system: string;
  messages: Anthropic.Beta.Messages.BetaMessageParam[];
  emit: (ev: StreamEvent) => void;
  meter: Meter;
  effort?: Effort;
  maxTokens?: number;
  searches?: number;
  fetches?: number;
  signal?: AbortSignal;
}): Promise<{ text: string; sources: { title: string; url: string }[] }> {
  const messages = [...opts.messages];
  const tools = webTools(opts.searches ?? 0, opts.fetches ?? 0);
  const sources = new Map<string, string>();
  let text = "";
  let container: string | undefined;

  for (let round = 0; round < 6; round++) {
    const stream = getClient().beta.messages.stream(
      {
        model: MODEL,
        max_tokens: opts.maxTokens ?? 16000,
        ...fallbackParams,
        output_config: { effort: opts.effort ?? "low" },
        system: opts.system,
        messages,
        ...(tools.length ? { tools } : {}),
        ...(container ? { container } : {}),
      },
      { signal: opts.signal },
    );
    stream.on("text", (delta) => {
      text += delta;
      opts.emit({ t: "text", v: delta });
    });
    stream.on("contentBlock", (block) => {
      if (block.type === "server_tool_use") {
        const input = (block.input ?? {}) as { query?: string; url?: string };
        if (block.name === "web_search" && input.query) opts.emit({ t: "status", v: `Searching: ${input.query}` });
        else if (block.name === "web_fetch" && input.url) opts.emit({ t: "status", v: `Reading: ${input.url}` });
        else opts.emit({ t: "status", v: "Filtering results…" });
      } else if (block.type === "web_search_tool_result" && Array.isArray(block.content)) {
        for (const r of block.content) {
          if (r.type === "web_search_result" && !sources.has(r.url)) {
            sources.set(r.url, r.title);
            opts.emit({ t: "source", title: r.title, url: r.url });
          }
        }
      }
    });
    const msg = await stream.finalMessage();
    opts.meter.add(msg.model, msg.usage);
    if (msg.container?.id) container = msg.container.id;
    if (msg.stop_reason === "refusal") throw new Error("Claude declined this request.");
    if (msg.stop_reason !== "pause_turn") break;
    // Server tool loop hit its limit: send the turn back unchanged and the server resumes it.
    messages.push({ role: "assistant", content: msg.content as Anthropic.Beta.Messages.BetaContentBlockParam[] });
  }
  return { text, sources: [...sources].map(([url, title]) => ({ url, title })) };
}

/* ───────────── route helpers ───────────── */

/** NDJSON streaming response: one JSON object per line; ends with a usage event. */
export function ndjson(run: (send: (ev: object) => void, meter: Meter, signal: AbortSignal) => Promise<void>, req: Request): Response {
  const enc = new TextEncoder();
  const meter = new Meter();
  const body = new ReadableStream({
    async start(controller) {
      const send = (ev: object) => {
        try {
          controller.enqueue(enc.encode(JSON.stringify(ev) + "\n"));
        } catch {
          /* client went away */
        }
      };
      try {
        await run(send, meter, req.signal);
        send({ t: "usage", v: meter.u });
        send({ t: "done" });
      } catch (e) {
        send({ t: "usage", v: meter.u });
        send({ t: "error", v: errorMessage(e) });
      } finally {
        try {
          controller.close();
        } catch {}
      }
    },
  });
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}

export function errorMessage(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return "Claude key is invalid. Check ANTHROPIC_API_KEY.";
  if (e instanceof Anthropic.RateLimitError) return "Claude is rate-limited right now. Wait a minute and retry.";
  if (e instanceof Anthropic.APIConnectionError) return "Couldn't reach Claude. Check the connection.";
  if (e instanceof Anthropic.APIError && /credit balance/i.test(e.message))
    return "Your Anthropic credit balance is empty. Add credits at console.anthropic.com → Billing, then try again. Saved progress is safe.";
  if (e instanceof Anthropic.APIError) return `Claude error ${e.status ?? ""}: ${e.message}`.trim();
  if (e instanceof Error) return e.message;
  return "Something went wrong.";
}

export const noKey = () =>
  Response.json({ error: "Claude isn't connected. Add ANTHROPIC_API_KEY to the environment and restart." }, { status: 503 });

/** JSON route: runs fn with a fresh meter and attaches what it cost as `_usage`. */
export async function jsonRoute<T extends object>(fn: (meter: Meter) => Promise<T>): Promise<Response> {
  if (!aiEnabled()) return noKey();
  const meter = new Meter();
  try {
    return Response.json({ ...(await fn(meter)), _usage: meter.u });
  } catch (e) {
    return Response.json({ error: errorMessage(e), _usage: meter.u }, { status: 500 });
  }
}
