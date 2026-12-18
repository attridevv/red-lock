"use client";
import { getState } from "./store";

/** Turn markdown + LaTeX into something a speech engine reads naturally. */
export function speakable(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\$\$([\s\S]*?)\$\$/g, (_, m) => latex(m))
    .replace(/\$([^$\n]+)\$/g, (_, m) => latex(m))
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^#+\s*/gm, "")
    .replace(/[*_`>|#]/g, "")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\n{2,}/g, ". ")
    .replace(/\s+/g, " ")
    .trim();
}

function latex(s: string) {
  return s
    .replace(/\\frac\{([^}]*)\}\{([^}]*)\}/g, "$1 over $2")
    .replace(/\\sqrt\{([^}]*)\}/g, "root of $1")
    .replace(/\^\{?2\}?/g, " squared")
    .replace(/\^\{?3\}?/g, " cubed")
    .replace(/\^\{([^}]*)\}/g, " to the power $1")
    .replace(/_\{([^}]*)\}/g, " $1")
    .replace(/\\(times|cdot)/g, " times ")
    .replace(/\\(le|leq)/g, " less than or equal to ")
    .replace(/\\(ge|geq)/g, " greater than or equal to ")
    .replace(/\\rightarrow|\\to/g, " gives ")
    .replace(/\\(alpha|beta|gamma|delta|theta|lambda|mu|pi|sigma|omega|Delta)/g, " $1 ")
    .replace(/\\[a-zA-Z]+/g, " ")
    .replace(/[{}\\]/g, " ");
}

export function voices(): SpeechSynthesisVoice[] {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return [];
  return window.speechSynthesis.getVoices().filter((v) => v.lang.startsWith("en"));
}

function pickVoice(): SpeechSynthesisVoice | undefined {
  const all = voices();
  const want = getState().settings.voice;
  return all.find((v) => v.name === want) ?? all.find((v) => v.lang === "en-IN") ?? all.find((v) => v.lang === "en-GB") ?? all[0];
}

const speakingListeners = new Set<(on: boolean) => void>();
export function onSpeaking(fn: (on: boolean) => void) {
  speakingListeners.add(fn);
  return () => void speakingListeners.delete(fn);
}
const setSpeaking = (on: boolean) => speakingListeners.forEach((f) => f(on));

/** Speak text in sentence-sized chunks (long utterances get cut off in some browsers). */
export function speak(md: string, opts: { force?: boolean } = {}) {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  const st = getState().settings;
  if (!st.narrate && !opts.force) return;
  stopSpeaking();
  const text = speakable(md);
  const chunks = text.match(/[^.!?]+[.!?]*/g)?.reduce<string[]>((acc, s) => {
    const last = acc[acc.length - 1];
    if (last && last.length + s.length < 220) acc[acc.length - 1] = last + s;
    else acc.push(s);
    return acc;
  }, []) ?? [text];
  const voice = pickVoice();
  chunks.forEach((c, i) => {
    const u = new SpeechSynthesisUtterance(c.trim());
    if (voice) u.voice = voice;
    u.rate = st.rate;
    if (i === 0) u.onstart = () => setSpeaking(true);
    if (i === chunks.length - 1) {
      u.onend = () => setSpeaking(false);
      u.onerror = () => setSpeaking(false);
    }
    window.speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  setSpeaking(false);
}

