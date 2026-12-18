import { aiEnabled, claudeStream, ndjson, noKey } from "@/lib/ai";
import { COACH_MODES, ctxBlock, PERSONA, type CoachMode, type Ctx } from "@/lib/prompts";

export const maxDuration = 300;

export async function POST(req: Request) {
  if (!aiEnabled()) return noKey();
  const { ctx, mode, messages, extra } = (await req.json()) as {
    ctx: Ctx; mode: CoachMode; messages: { role: "user" | "assistant"; content: string }[]; extra?: string;
  };
  const m: CoachMode = mode in COACH_MODES ? mode : "chat";
  const system = `${PERSONA}\n\n${COACH_MODES[m]}\n\n${ctxBlock(ctx)}${extra ? `\n\n<details>\n${extra.slice(0, 20000)}\n</details>` : ""}`;
  const history = (messages ?? []).slice(-10).filter((x) => x.content?.trim());
  while (history.length && history[0].role !== "user") history.shift();
  const msgs = history.length ? history : [{ role: "user" as const, content: m === "briefing" ? "Brief me." : "Debrief me." }];
  return ndjson(async (send, meter, signal) => {
    await claudeStream({
      system,
      messages: msgs,
      emit: send,
      meter,
      effort: "low",
      maxTokens: m === "chat" ? 8000 : 4000,
      signal,
    });
  }, req);
}
