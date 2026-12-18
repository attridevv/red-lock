"use client";
import { useCallback, useMemo, useRef, useState } from "react";
import { streamNDJSON, type StreamEv } from "./api";
import { buildCtx, masteryMap } from "./engine";
import { useMission, useStore } from "./store";

export function useCtx() {
  const s = useStore();
  const m = useMission();
  return useMemo(() => (m ? buildCtx(s, m) : null), [s, m]);
}

export function useMastery() {
  const s = useStore();
  const m = useMission();
  return useMemo(() => (m ? masteryMap(s, m.id) : {}), [s, m]);
}

/** Streams text from an NDJSON route; exposes live text, status line and sources. */
export function useStreamText() {
  const [text, setText] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sources, setSources] = useState<{ title: string; url: string }[]>([]);
  const ctl = useRef<AbortController | null>(null);

  const run = useCallback(async (url: string, body: unknown, onEvent?: (ev: StreamEv) => void): Promise<string | null> => {
    ctl.current?.abort();
    const c = new AbortController();
    ctl.current = c;
    setText("");
    setStatus("");
    setSources([]);
    setError(null);
    setBusy(true);
    let acc = "";
    try {
      await streamNDJSON(
        url,
        body,
        (ev) => {
          if (ev.t === "text") {
            acc += ev.v;
            setText(acc);
            setStatus("");
          } else if (ev.t === "status" || ev.t === "phase") setStatus(ev.v);
          else if (ev.t === "source") setSources((p) => (p.some((x) => x.url === ev.url) ? p : [...p, { title: ev.title, url: ev.url }]));
          onEvent?.(ev);
        },
        c.signal,
      );
      return acc;
    } catch (e) {
      if (c.signal.aborted) return null;
      setError(e instanceof Error ? e.message : String(e));
      return null;
    } finally {
      if (ctl.current === c) {
        setBusy(false);
        setStatus("");
      }
    }
  }, []);

  const stop = useCallback(() => {
    ctl.current?.abort();
    setBusy(false);
  }, []);

  return { text, setText, status, busy, error, sources, run, stop };
}
