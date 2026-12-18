"use client";
import { useSyncExternalStore } from "react";
import type { Dossier, Grade, Phases, QuestionOut } from "./schemas";

export type Mission = {
  id: string;
  exam: string;
  course: string;
  examDate: string;
  target: string;
  level: string;
  hoursPerDay: number;
  notes: string;
  createdAt: string;
  dossier?: Dossier;
  phases?: Phases;
};

export type Question = QuestionOut & { id: string; section?: string };
export type Answer = number[] | number | null;

export type Attempt = {
  id: string;
  missionId: string;
  kind: "quiz" | "mock";
  title: string;
  at: string;
  durationSec: number;
  usedSec: number;
  questions: Question[];
  answers: Answer[];
  timePerQ: number[];
  score: number;
  max: number;
  correct: number;
  wrong: number;
  skipped: number;
  debrief?: string;
};

export type Card = {
  id: string;
  missionId: string;
  topicId: string;
  front: string;
  back: string;
  box: number;
  due: string;
  reps: number;
  lapses: number;
};

export type Assignment = {
  id: string;
  missionId: string;
  topicId: string;
  title: string;
  brief: string;
  rubric: { criterion: string; marks: number }[];
  timeMin: number;
  createdAt: string;
  submission?: string;
  grade?: Grade;
};

export type ChatMsg = { role: "user" | "assistant"; content: string; at: string };

export type State = {
  v: 1;
  missionId: string | null;
  missions: Mission[];
  attempts: Attempt[];
  cards: Card[];
  assignments: Assignment[];
  chat: Record<string, ChatMsg[]>;
  lessons: Record<string, { md: string; at: string }>;
  done: Record<string, string[]>;
  activity: Record<string, number>;
  briefing: Record<string, { date: string; text: string }>;
  settings: { narrate: boolean; rate: number; voice: string };
  usage: Spend;
};

export type Spend = { calls: number; inTok: number; outTok: number; searches: number; usd: number; byDay: Record<string, number> };

const KEY = "redlock-v1";
const EMPTY: State = {
  v: 1,
  missionId: null,
  missions: [],
  attempts: [],
  cards: [],
  assignments: [],
  chat: {},
  lessons: {},
  done: {},
  activity: {},
  briefing: {},
  settings: { narrate: true, rate: 1.05, voice: "" },
  usage: { calls: 0, inTok: 0, outTok: 0, searches: 0, usd: 0, byDay: {} },
};

let state: State = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function load() {
  if (loaded || typeof window === "undefined") return;
  loaded = true;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) state = { ...EMPTY, ...JSON.parse(raw), settings: { ...EMPTY.settings, ...JSON.parse(raw).settings } };
  } catch {
    /* corrupted: start clean */
  }
}

/** Save synchronously: a debounced save can be lost if the tab navigates or closes right after a change. */
function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (e) {
    console.warn("Red Lock: could not save", e);
  }
}

export function setState(fn: (s: State) => State) {
  load();
  state = fn(state);
  persist();
  listeners.forEach((l) => l());
}

export function getState(): State {
  load();
  return state;
}

function subscribe(l: () => void) {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY && e.newValue) {
      try {
        state = JSON.parse(e.newValue);
        l();
      } catch {}
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useStore(): State {
  return useSyncExternalStore(subscribe, getState, () => EMPTY);
}

/** True once the client has read localStorage (avoid flashing onboarding). */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
}

export function useMission(): Mission | null {
  const s = useStore();
  return s.missions.find((m) => m.id === s.missionId) ?? null;
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function today(d = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(date: string, n: number): string {
  const d = new Date(date + "T12:00:00");
  d.setDate(d.getDate() + n);
  return today(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b + "T12:00:00").getTime() - new Date(a + "T12:00:00").getTime()) / 86400000);
}

export function addXP(n: number) {
  const d = today();
  setState((s) => ({ ...s, activity: { ...s.activity, [d]: (s.activity[d] ?? 0) + n } }));
}

export function markDone(taskKey: string) {
  const d = today();
  setState((s) => {
    const list = s.done[d] ?? [];
    if (list.includes(taskKey)) return s;
    return { ...s, done: { ...s.done, [d]: [...list, taskKey] } };
  });
}

export function toggleDone(taskKey: string) {
  const d = today();
  setState((s) => {
    const list = s.done[d] ?? [];
    return { ...s, done: { ...s.done, [d]: list.includes(taskKey) ? list.filter((k) => k !== taskKey) : [...list, taskKey] } };
  });
}

/** Add what one Claude request cost (reported by the server) to the running total. */
export function recordUsage(u: { calls: number; inTok: number; outTok: number; searches: number; usd: number } | undefined) {
  if (!u || !u.calls) return;
  const d = today();
  setState((s) => {
    const cur = s.usage ?? EMPTY.usage;
    return {
      ...s,
      usage: {
        calls: cur.calls + u.calls,
        inTok: cur.inTok + u.inTok,
        outTok: cur.outTok + u.outTok,
        searches: cur.searches + u.searches,
        usd: cur.usd + u.usd,
        byDay: { ...cur.byDay, [d]: (cur.byDay[d] ?? 0) + u.usd },
      },
    };
  });
}

export function exportData(): string {
  return JSON.stringify(getState(), null, 2);
}

export function importData(json: string) {
  const parsed = JSON.parse(json) as State;
  if (parsed?.v !== 1 || !Array.isArray(parsed.missions)) throw new Error("Not a Red Lock backup.");
  setState(() => ({ ...EMPTY, ...parsed }));
}

export function resetAll() {
  setState(() => EMPTY);
}
