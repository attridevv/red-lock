"use client";
import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Loader2, Square, Volume2 } from "lucide-react";
import { onSpeaking, speak, stopSpeaking } from "@/lib/speech";
import { FIRE } from "@/lib/actions";

/**
 * Red Lock emblem: an angular padlock whose shackle is a sharp blade point
 * and whose keyhole is an upward strike, meaning locked in and rising.
 */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <path d="M19 28 L19 19 L32 7 L45 19 L45 28" fill="none" stroke="currentColor" strokeWidth="5" strokeLinejoin="miter" strokeLinecap="square" />
      <path d="M10 27 H54 L50 55 L32 60 L14 55 Z" fill="#e3172e" />
      <path d="M10 27 H54 L53 33 H11 Z" fill="#ff3a4e" />
      <path d="M32 35 L39 46 H35 V53 H29 V46 H25 Z" fill="#09090a" />
    </svg>
  );
}

export function PageHead({ kicker, title, sub, right }: { kicker: string; title: string; sub?: React.ReactNode; right?: React.ReactNode }) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <div className="label mb-2 flex items-center gap-2">
          <span className="inline-block h-1.5 w-1.5 bg-red" />
          {kicker}
        </div>
        <h1 className="display text-4xl sm:text-5xl">{title}</h1>
        {sub && <p className="mt-2 max-w-2xl text-[15px] text-mute">{sub}</p>}
      </div>
      {right && <div className="flex flex-wrap items-center gap-2">{right}</div>}
    </header>
  );
}

export function Spinner({ label }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm text-mute">
      <Loader2 className="h-4 w-4 animate-spin text-red" />
      {label}
    </span>
  );
}

export function ErrorBox({ msg, onRetry }: { msg: string; onRetry?: () => void }) {
  return (
    <div className="rounded-xl border border-red/40 bg-red/10 p-4 text-sm" role="alert">
      <div className="font-semibold text-red-hot">That didn&apos;t work.</div>
      <div className="mt-1 text-bone/90">{msg}</div>
      {onRetry && (
        <button className="btn btn-ghost btn-sm mt-3" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Empty({ title, body, cta }: { title: string; body: string; cta?: { href: string; label: string } }) {
  return (
    <div className="card flex flex-col items-start gap-3 p-6">
      <div className="display text-2xl">{title}</div>
      <p className="max-w-lg text-sm text-mute">{body}</p>
      {cta && (
        <Link href={cta.href} className="btn btn-red btn-sm">
          {cta.label}
        </Link>
      )}
    </div>
  );
}

export function Stat({ label, value, sub, hot }: { label: string; value: React.ReactNode; sub?: React.ReactNode; hot?: boolean }) {
  return (
    <div className={`${hot ? "card-hot" : "card"} p-4`}>
      <div className="label">{label}</div>
      <div className="num mt-2 text-3xl font-semibold">{value}</div>
      {sub && <div className="mt-1 text-xs text-mute">{sub}</div>}
    </div>
  );
}

let speakingNow = false;
const speakSubs = new Set<() => void>();
if (typeof window !== "undefined") {
  onSpeaking((on) => {
    speakingNow = on;
    speakSubs.forEach((f) => f());
  });
}
function subscribeSpeaking(cb: () => void) {
  speakSubs.add(cb);
  return () => void speakSubs.delete(cb);
}

export function useSpeaking() {
  return useSyncExternalStore(subscribeSpeaking, () => speakingNow, () => false);
}

export function NarrateButton({ text, small }: { text: string; small?: boolean }) {
  const on = useSpeaking();
  return (
    <button
      type="button"
      className={`btn btn-ghost ${small ? "btn-sm" : ""}`}
      onClick={() => (on ? stopSpeaking() : speak(text, { force: true }))}
      disabled={!text}
      aria-label={on ? "Stop narration" : "Narrate"}
    >
      {on ? <Square className="h-4 w-4 text-red" /> : <Volume2 className="h-4 w-4" />}
      {on ? "Stop" : "Narrate"}
    </button>
  );
}

let aiCache: boolean | null = null;
export function useAIStatus() {
  const [ai, setAi] = useState<boolean | null>(aiCache);
  useEffect(() => {
    if (aiCache !== null) return;
    fetch("/api/status")
      .then((r) => r.json())
      .then((d) => setAi((aiCache = Boolean(d.ai))))
      .catch(() => setAi(false));
  }, []);
  return ai;
}

export function Bar({ value, color }: { value: number; color?: string }) {
  return (
    <div className="bar">
      <i style={{ width: `${Math.max(0, Math.min(100, value * 100))}%`, background: color }} />
    </div>
  );
}

export function masteryColor(x: number | null | undefined) {
  if (x == null) return "#36363b";
  if (x < 0.4) return "#e3172e";
  if (x < 0.65) return "#f5b301";
  return "#34d399";
}

/** Rotating line of fire for loading screens. */
export function FireLine() {
  const [i, setI] = useState(() => Math.floor(Math.random() * FIRE.length));
  useEffect(() => {
    const t = setInterval(() => setI((x) => (x + 1) % FIRE.length), 4500);
    return () => clearInterval(t);
  }, []);
  return <p className="mt-4 text-mute">{FIRE[i]}</p>;
}
