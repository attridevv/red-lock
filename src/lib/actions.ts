"use client";
import { postJSON } from "./api";
import { isCorrect, marking, scoreAttempt } from "./engine";
import type { Ctx } from "./prompts";
import type { QuestionOut } from "./schemas";
import { addXP, markDone, setState, today, uid, type Answer, type Attempt, type Mission, type Question, type State } from "./store";

type TopicIn = { id: string; subject: string; name: string; subtopics: string[]; pyqNote: string };

export function allowedTypes(m: Mission): string[] {
  const qt = (m.dossier?.pattern.questionTypes ?? []).join(" ").toLowerCase();
  const types = ["single"];
  if (/multi|more than one|one or more|msq/.test(qt)) types.push("multi");
  if (/numer|integer|nat\b|numerical/.test(qt)) types.push("numeric");
  return types;
}

/** Ask for questions in parallel chunks of ≤10 so big sets come back fast. */
export async function generateQuestions(opts: {
  ctx: Ctx;
  topics: TopicIn[];
  count: number;
  difficulty: string;
  types: string[];
  avoid: string[];
  section?: string;
  onProgress?: (done: number, total: number) => void;
}): Promise<Question[]> {
  const chunks: number[] = [];
  for (let left = opts.count; left > 0; left -= 10) chunks.push(Math.min(10, left));
  let done = 0;
  const results = await Promise.all(
    chunks.map(async (c, ci) => {
      // Give each chunk a different slice of topics so parallel chunks don't overlap.
      const per = Math.max(1, Math.ceil(opts.topics.length / chunks.length));
      const slice = chunks.length > 1 && opts.topics.length > chunks.length ? opts.topics.slice(ci * per, ci * per + per) : opts.topics;
      const r = await postJSON<{ questions: QuestionOut[] }>("/api/quiz", {
        ctx: opts.ctx,
        topics: slice.length ? slice : opts.topics,
        count: c,
        difficulty: opts.difficulty,
        types: opts.types,
        avoid: opts.avoid,
        section: opts.section,
      });
      done += c;
      opts.onProgress?.(done, opts.count);
      return r.questions;
    }),
  );
  const valid = new Set(opts.topics.map((t) => t.id));
  return results
    .flat()
    .filter((q) => q.stem && (q.type === "numeric" ? q.numericAnswer != null : q.options.length >= 2 && q.correct.length > 0))
    .map((q) => ({ ...q, id: uid(), topicId: valid.has(q.topicId) ? q.topicId : opts.topics[0].id, section: opts.section }));
}

export function seenStems(s: State, missionId: string, topicIds: string[]): string[] {
  const set = new Set(topicIds);
  return s.attempts
    .filter((a) => a.missionId === missionId)
    .flatMap((a) => a.questions.filter((q) => set.has(q.topicId)).map((q) => q.stem.slice(0, 90)))
    .slice(-60);
}

export function saveAttempt(m: Mission, kind: Attempt["kind"], title: string, questions: Question[], p: { answers: Answer[]; timePerQ: number[]; usedSec: number }, durationSec: number): Attempt {
  const sc = scoreAttempt(questions, p.answers, marking(m));
  const a: Attempt = { id: uid(), missionId: m.id, kind, title, at: new Date().toISOString(), durationSec, usedSec: p.usedSec, questions, answers: p.answers, timePerQ: p.timePerQ, ...sc };
  setState((s) => ({ ...s, attempts: [...s.attempts, a] }));
  addXP(kind === "mock" ? 120 : 10 + sc.correct * 3);
  const d = today();
  if (kind === "mock") markDone(`${d}:mock`);
  else new Set(questions.map((q) => q.topicId)).forEach((t) => markDone(`${d}:quiz:${t}`));
  return a;
}

export const toTopicIn = (t: NonNullable<Mission["dossier"]>["topics"][number]): TopicIn => ({ id: t.id, subject: t.subject, name: t.name, subtopics: t.subtopics, pyqNote: t.pyqNote });

export const FIRE = [
  "Every question you get wrong here is one you won't get wrong in the hall.",
  "The paper is being set. The cutoff doesn't care how you feel today.",
  "Somebody with your rank is practising right now. Out-work them.",
  "Pressure is a privilege. Breathe, then attack.",
  "Accuracy first. Speed comes from reps.",
  "The exam hall rewards the person who's already been there a hundred times.",
];

/**
 * Free practice: every question whose most recent answer was wrong or skipped.
 * Re-drilling these costs nothing, since they're already saved.
 */
export function mistakesBank(s: State, missionId: string, topicIds?: string[]): Question[] {
  const latest = new Map<string, { q: Question; ok: boolean }>();
  s.attempts
    .filter((a) => a.missionId === missionId)
    .sort((a, b) => a.at.localeCompare(b.at))
    .forEach((a) =>
      a.questions.forEach((q, i) => {
        latest.set(q.stem, { q, ok: isCorrect(q, a.answers[i]) === true });
      }),
    );
  const want = topicIds?.length ? new Set(topicIds) : null;
  return [...latest.values()].filter((x) => !x.ok && (!want || want.has(x.q.topicId))).map((x) => ({ ...x.q, id: uid() }));
}
