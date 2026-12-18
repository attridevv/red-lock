"use client";
import { recordUsage } from "./store";

type UsageEv = { calls: number; inTok: number; outTok: number; searches: number; usd: number };

export async function postJSON<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  const data = await res.json().catch(() => ({}));
  recordUsage((data as { _usage?: UsageEv })._usage);
  if (!res.ok || (data as { error?: string }).error) throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  return data as T;
}

export type StreamEv =
  | { t: "text"; v: string }
  | { t: "status"; v: string }
  | { t: "phase"; v: string }
  | { t: "source"; title: string; url: string }
  | { t: "dossier"; v: unknown }
  | { t: "error"; v: string }
  | { t: "usage"; v: UsageEv }
  | { t: "done" };

/** POST and read an NDJSON stream, one event per line. Throws on an error event. */
export async function streamNDJSON(url: string, body: unknown, onEvent: (ev: StreamEv) => void, signal?: AbortSignal): Promise<void> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal });
  if (!res.ok || !res.body) {
    const data = await res.json().catch(() => ({}));
    throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = "";
  let err: string | null = null;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n")) >= 0) {
      const line = buf.slice(0, i).trim();
      buf = buf.slice(i + 1);
      if (!line) continue;
      try {
        const ev = JSON.parse(line) as StreamEv;
        if (ev.t === "error") err = ev.v;
        if (ev.t === "usage") recordUsage(ev.v);
        onEvent(ev);
      } catch {
        /* partial line */
      }
    }
  }
  if (err) throw new Error(err);
}
