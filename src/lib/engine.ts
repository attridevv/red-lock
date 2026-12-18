import type { Ctx } from "./prompts";
import { addDays, daysBetween, today, type Answer, type Attempt, type Card, type Mission, type Question, type State } from "./store";

type Topic = NonNullable<Mission["dossier"]>["topics"][number];

/* ───────────── scoring ───────────── */

export function isCorrect(q: Question, a: Answer): boolean | null {
  if (a === null || a === undefined || (Array.isArray(a) && a.length === 0)) return null;
  if (q.type === "numeric") {
    if (typeof a !== "number" || q.numericAnswer == null) return false;
    const tol = q.tolerance ?? Math.max(0.01, Math.abs(q.numericAnswer) * 0.01);
    return Math.abs(a - q.numericAnswer) <= tol;
  }
  if (!Array.isArray(a)) return false;
  const want = [...q.correct].sort().join(",");
  return [...a].sort().join(",") === want;
}

export function scoreAttempt(questions: Question[], answers: Answer[], marking: { correct: number; wrong: number; unattempted: number }) {
  let score = 0, correct = 0, wrong = 0, skipped = 0;
  questions.forEach((q, i) => {
    const r = isCorrect(q, answers[i]);
    if (r === null) {
      skipped++;
      score += marking.unattempted;
    } else if (r) {
      correct++;
      score += marking.correct;
    } else {
      wrong++;
      // Numeric answers usually carry no negative marking in CBT exams.
      score += q.type === "numeric" ? 0 : marking.wrong;
    }
  });
  return { score: round1(score), max: questions.length * marking.correct, correct, wrong, skipped };
}

export const round1 = (n: number) => Math.round(n * 10) / 10;

export function marking(m: Mission | null) {
  const mk = m?.dossier?.marking;
  return { correct: mk?.correct || 4, wrong: mk?.wrong ?? -1, unattempted: mk?.unattempted ?? 0 };
}

/* ───────────── mastery ───────────── */

export type Mastery = { topicId: string; seen: number; acc: number | null; mastery: number | null; cardStrength: number | null };

/** Recency-weighted accuracy per topic, blended with flashcard strength. 0..1, null = never tested. */
export function masteryMap(s: State, missionId: string): Record<string, Mastery> {
  const out: Record<string, { w: number; c: number; n: number }> = {};
  const atts = s.attempts.filter((a) => a.missionId === missionId).sort((a, b) => b.at.localeCompare(a.at));
  atts.forEach((a, ai) => {
    const decay = Math.pow(0.85, ai);
    a.questions.forEach((q, i) => {
      const r = isCorrect(q, a.answers[i]);
      const o = (out[q.topicId] ??= { w: 0, c: 0, n: 0 });
      o.n++;
      o.w += decay;
      if (r) o.c += decay;
    });
  });
  const cardsBy: Record<string, Card[]> = {};
  s.cards.filter((c) => c.missionId === missionId).forEach((c) => (cardsBy[c.topicId] ??= []).push(c));
  const ids = new Set([...Object.keys(out), ...Object.keys(cardsBy)]);
  const res: Record<string, Mastery> = {};
  ids.forEach((id) => {
    const o = out[id];
    const acc = o ? (o.c + 0.5) / (o.w + 1) : null; // shrink small samples towards 50%
    const cards = cardsBy[id];
    const cardStrength = cards?.length ? cards.reduce((t, c) => t + Math.min(c.box, 5) / 5, 0) / cards.length : null;
    const confidence = o ? Math.min(1, o.n / 12) : 0;
    let mastery: number | null = null;
    if (acc != null) mastery = acc * (0.55 + 0.45 * confidence); // few questions = less trust
    if (acc != null && cardStrength != null) mastery = mastery! * 0.85 + cardStrength * 0.15;
    if (acc == null && cardStrength != null) mastery = cardStrength * 0.4;
    res[id] = { topicId: id, seen: o?.n ?? 0, acc, mastery, cardStrength };
  });
  return res;
}

export function readiness(m: Mission, mm: Record<string, Mastery>) {
  const topics = m.dossier?.topics ?? [];
  const total = topics.reduce((t, x) => t + (x.weight || 1), 0) || 1;
  let score = 0, covered = 0;
  topics.forEach((t) => {
    const w = t.weight || 1;
    const k = mm[t.id]?.mastery;
    if (k != null) {
      score += w * k;
      covered += w;
    }
  });
  return { readiness: Math.round((score / total) * 100), coverage: Math.round((covered / total) * 100) };
}

/** Projected exam score from recent mocks (or readiness if no mocks), out of totalMarks. */
export function projection(s: State, m: Mission, mm: Record<string, Mastery>) {
  const total = m.dossier?.pattern.totalMarks || 100;
  const mocks = s.attempts.filter((a) => a.missionId === m.id && a.kind === "mock").sort((a, b) => b.at.localeCompare(a.at)).slice(0, 3);
  const { readiness: r } = readiness(m, mm);
  if (mocks.length) {
    const pct = mocks.reduce((t, a) => t + Math.max(0, a.score) / (a.max || 1), 0) / mocks.length;
    return { marks: Math.round(pct * total), total, basis: `last ${mocks.length} mock${mocks.length > 1 ? "s" : ""}` };
  }
  return { marks: Math.round((r / 100) * total * 0.9), total, basis: "readiness (no mocks yet)" };
}

export function latestCutoff(m: Mission) {
  const cs = m.dossier?.cutoffs ?? [];
  const withMarks = cs.find((c) => c.marksOutOfTotal != null);
  return { label: cs[0] ? `${cs[0].value} (${cs[0].category}, ${cs[0].year})` : null, marks: withMarks?.marksOutOfTotal ?? null };
}

export function weakest(m: Mission, mm: Record<string, Mastery>, n = 5): Topic[] {
  const topics = m.dossier?.topics ?? [];
  const yieldW = { high: 1.5, medium: 1, low: 0.6 } as const;
  return [...topics]
    .map((t) => ({ t, need: (t.weight || 1) * yieldW[t.yield] * (1 - (mm[t.id]?.mastery ?? 0.25)) }))
    .sort((a, b) => b.need - a.need)
    .slice(0, n)
    .map((x) => x.t);
}

/* ───────────── context for AI ───────────── */

export function buildCtx(s: State, m: Mission): Ctx {
  const d = m.dossier;
  const mm = masteryMap(s, m.id);
  const { readiness: r } = readiness(m, mm);
  const tested = (d?.topics ?? []).filter((t) => mm[t.id]?.mastery != null);
  const sorted = [...tested].sort((a, b) => (mm[a.id].mastery ?? 0) - (mm[b.id].mastery ?? 0));
  const recent = s.attempts
    .filter((a) => a.missionId === m.id)
    .sort((a, b) => b.at.localeCompare(a.at))
    .slice(0, 4)
    .map((a) => `${a.kind} "${a.title}" ${a.score}/${a.max} (${a.correct}✓ ${a.wrong}✗ ${a.skipped} skipped)`);
  const cut = latestCutoff(m);
  return {
    exam: d?.examName || m.exam,
    course: m.course,
    examDate: m.examDate,
    today: today(),
    daysLeft: Math.max(0, daysBetween(today(), m.examDate)),
    target: m.target,
    level: m.level,
    hoursPerDay: m.hoursPerDay,
    pattern: d ? `${d.pattern.totalQuestions} questions, ${d.pattern.totalMarks} marks, ${d.pattern.durationMin} min, ${d.pattern.mode}; sections: ${d.pattern.sections.map((x) => `${x.name} (${x.questions}Q)`).join(", ")}; types: ${d.pattern.questionTypes.join(", ")}` : undefined,
    marking: d ? `+${d.marking.correct} correct, ${d.marking.wrong} wrong, ${d.marking.unattempted} unattempted. ${d.marking.note}` : undefined,
    cutoff: cut.label ? `${cut.label}; safe target ${d?.targetMarks}/${d?.pattern.totalMarks}` : undefined,
    weakTopics: sorted.slice(0, 5).map((t) => `${t.name} ${Math.round((mm[t.id].mastery ?? 0) * 100)}%`),
    strongTopics: sorted.slice(-3).reverse().map((t) => `${t.name} ${Math.round((mm[t.id].mastery ?? 0) * 100)}%`),
    recent,
    readiness: d ? r : undefined,
  };
}

/* ───────────── daily orders ───────────── */

export type Order = { key: string; kind: "learn" | "quiz" | "cards" | "assign" | "mock" | "revise"; label: string; detail: string; href: string; xp: number };

export function currentPhase(m: Mission, date = today()) {
  const ph = m.phases?.phases ?? [];
  return ph.find((p) => p.start <= date && date <= p.end) ?? (date < (ph[0]?.start ?? "") ? ph[0] : ph[ph.length - 1]) ?? null;
}

export function ordersFor(s: State, m: Mission, date = today()): Order[] {
  const d = m.dossier;
  if (!d) return [{ key: `${date}:recon`, kind: "revise", label: "Run recon", detail: "Build the exam dossier first.", href: "/recon", xp: 0 }];
  const mm = masteryMap(s, m.id);
  const phase = currentPhase(m, date);
  const left = daysBetween(date, m.examDate);
  const pool = (phase?.topicIds.length ? d.topics.filter((t) => phase.topicIds.includes(t.id)) : d.topics);
  const yieldW = { high: 1.5, medium: 1, low: 0.6 } as const;
  const ranked = [...(pool.length ? pool : d.topics)].sort(
    (a, b) => b.weight * yieldW[b.yield] * (1 - (mm[b.id]?.mastery ?? 0.2)) - a.weight * yieldW[a.yield] * (1 - (mm[a.id]?.mastery ?? 0.2)),
  );
  // Rotate through the ranked list day by day so the same topic isn't served forever.
  const dayIdx = Math.max(0, daysBetween(m.createdAt.slice(0, 10), date));
  const pick = (k: number) => ranked[(dayIdx * 2 + k) % Math.max(1, ranked.length)];
  const unseen = ranked.find((t) => mm[t.id]?.mastery == null);
  const a = unseen ?? pick(0);
  const b = pick(1) === a ? pick(2) : pick(1);
  const weak = weakest(m, mm, 1)[0];
  const due = s.cards.filter((c) => c.missionId === m.id && c.due <= date).length;
  const out: Order[] = [];
  const hours = m.hoursPerDay;

  if (left <= 0) return [{ key: `${date}:exam`, kind: "revise", label: "Exam day", detail: "Light revision of your error log. Sleep, eat, arrive early. Execute.", href: "/stats", xp: 0 }];

  if (left > 10 && a) out.push({ key: `${date}:learn:${a.id}`, kind: "learn", label: `Learn: ${a.name}`, detail: `${a.subject} · ${a.yield} yield · ~${a.weight}% of paper`, href: `/learn?t=${a.id}`, xp: 30 });
  if (a) out.push({ key: `${date}:quiz:${a.id}`, kind: "quiz", label: `Drill: ${a.name}`, detail: "10 exam-style questions, timed", href: `/quiz?t=${a.id}`, xp: 40 });
  if (weak && weak.id !== a?.id) out.push({ key: `${date}:quiz:${weak.id}`, kind: "quiz", label: `Fix weakness: ${weak.name}`, detail: `Mastery ${pct(mm[weak.id]?.mastery)}. Hit it until it breaks.`, href: `/quiz?t=${weak.id}`, xp: 40 });
  if (due > 0) out.push({ key: `${date}:cards`, kind: "cards", label: `Review ${due} due flashcard${due > 1 ? "s" : ""}`, detail: "Spaced repetition. Don't break the chain.", href: "/cards", xp: 20 });
  else if (b) out.push({ key: `${date}:cards`, kind: "cards", label: `Forge cards: ${b.name}`, detail: "Build recall for tomorrow.", href: `/cards?t=${b.id}`, xp: 20 });

  const mocksPerWeek = phase?.mocksPerWeek ?? (left < 30 ? 3 : 1);
  const mockDay = mocksPerWeek > 0 && (left <= 10 ? true : dayIdx % Math.max(1, Math.round(7 / mocksPerWeek)) === Math.round(7 / mocksPerWeek) - 1);
  if (mockDay && hours >= 3) out.push({ key: `${date}:mock`, kind: "mock", label: "Full mock under exam conditions", detail: `${d.pattern.durationMin} min · fullscreen · no breaks`, href: "/mock", xp: 120 });
  else if (mockDay) out.push({ key: `${date}:mock`, kind: "mock", label: "Mini mock", detail: "30 min sprint in the real pattern", href: "/mock?len=mini", xp: 60 });

  if (dayIdx % 3 === 2 && b) out.push({ key: `${date}:assign:${b.id}`, kind: "assign", label: `Assignment: ${b.name}`, detail: "Written work, graded hard", href: `/assignments?t=${b.id}`, xp: 50 });
  return out;
}

export const pct = (x: number | null | undefined) => (x == null ? "—" : `${Math.round(x * 100)}%`);

/* ───────────── streak / xp ───────────── */

export function streak(s: State): number {
  let n = 0;
  let d = today();
  if (!(s.activity[d] > 0)) d = addDays(d, -1);
  while (s.activity[d] > 0) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

export function totalXP(s: State) {
  return Object.values(s.activity).reduce((a, b) => a + b, 0);
}

export function rankFor(xp: number) {
  const ranks = ["Recruit", "Contender", "Challenger", "Hunter", "Striker", "Elite", "Ace", "Apex", "Monster"];
  const lvl = Math.floor(Math.sqrt(xp / 60));
  const cur = lvl * lvl * 60, next = (lvl + 1) * (lvl + 1) * 60;
  return { level: lvl + 1, title: ranks[Math.min(ranks.length - 1, Math.floor(lvl / 2))], progress: (xp - cur) / (next - cur), toNext: next - xp };
}

/* ───────────── spaced repetition (Leitner) ───────────── */

const INTERVALS = [0, 1, 3, 7, 16, 35];
export function reviewCard(c: Card, grade: "again" | "hard" | "good" | "easy"): Card {
  const t = today();
  if (grade === "again") return { ...c, box: 1, due: t, reps: c.reps + 1, lapses: c.lapses + 1 };
  const box = grade === "hard" ? Math.max(1, c.box) : grade === "good" ? Math.min(5, c.box + 1) : Math.min(5, c.box + 2);
  const days = grade === "hard" ? Math.max(1, Math.ceil(INTERVALS[box] / 2)) : INTERVALS[box];
  return { ...c, box, due: addDays(t, days), reps: c.reps + 1 };
}

/* ───────────── attempts ───────────── */

export function attemptSummary(a: Attempt) {
  const acc = a.correct + a.wrong ? a.correct / (a.correct + a.wrong) : 0;
  return { acc, pct: a.max ? a.score / a.max : 0 };
}

export function topicName(m: Mission | null, id: string) {
  return m?.dossier?.topics.find((t) => t.id === id)?.name ?? id;
}

/* ───────────── free (no-AI) coach text ───────────── */

const CLOSERS = [
  "You should want it as much as you want to breathe.",
  "Small reps, every day. That's the whole secret.",
  "Today's work is tomorrow's confidence in the hall.",
  "Show up, do the work, let the score follow.",
  "Calm mind, sharp pen. Go.",
];

/** Morning briefing built from the numbers alone, costs nothing. */
export function localBriefing(s: State, m: Mission): string {
  const d = m.dossier;
  const left = Math.max(0, daysBetween(today(), m.examDate));
  const mm = masteryMap(s, m.id);
  const lines: string[] = [];
  lines.push(`**${left} days to go.**`);
  if (d) {
    const proj = projection(s, m, mm);
    const cut = latestCutoff(m);
    if (cut.marks != null) {
      const gap = proj.marks - cut.marks;
      lines.push(gap >= 0 ? `Projected **${proj.marks}/${proj.total}**, ${gap} above the last cutoff. Now push toward the safe target of ${d.targetMarks}.` : `Projected **${proj.marks}/${proj.total}**, ${-gap} short of the last cutoff (${cut.marks}). Every drill today closes that gap.`);
    } else lines.push(`Projected **${proj.marks}/${proj.total}** (${proj.basis}).`);
    const orders = ordersFor(s, m).filter((o) => !(s.done[today()] ?? []).includes(o.key)).slice(0, 3);
    if (orders.length) lines.push(`Today: ${orders.map((o) => o.label).join(" · ")}.`);
    const w = weakest(m, mm, 1)[0];
    if (w && mm[w.id]?.mastery != null) lines.push(`Biggest leak: **${w.name}** at ${pct(mm[w.id]?.mastery)}.`);
  }
  const st = streak(s);
  if (st > 1) lines.push(`${st}-day streak. Keep it alive.`);
  lines.push(`_${CLOSERS[daysBetween("2026-01-01", today()) % CLOSERS.length]}_`);
  return lines.join("\n\n");
}

/** Post-test debrief from the attempt itself, costs nothing. */
export function localDebrief(a: Attempt, m: Mission): string {
  const mk = marking(m);
  const by: Record<string, { c: number; n: number; t: number }> = {};
  a.questions.forEach((q, i) => {
    const o = (by[q.topicId] ??= { c: 0, n: 0, t: 0 });
    o.n++;
    o.t += a.timePerQ[i] ?? 0;
    if (isCorrect(q, a.answers[i])) o.c++;
  });
  const topics = Object.entries(by).map(([id, o]) => ({ id, ...o, acc: o.c / o.n, avgT: o.t / o.n }));
  const worst = [...topics].sort((x, y) => x.acc - y.acc)[0];
  const slowest = [...topics].sort((x, y) => y.avgT - x.avgT)[0];
  const lostNeg = a.wrong * Math.abs(mk.wrong);
  const attempted = a.correct + a.wrong;
  const acc = attempted ? a.correct / attempted : 0;
  const allowance = m.dossier?.pattern.totalQuestions ? (m.dossier.pattern.durationMin * 60) / m.dossier.pattern.totalQuestions : null;
  const avgT = a.timePerQ.reduce((x, y) => x + y, 0) / Math.max(1, a.questions.length);
  const out: string[] = [];
  out.push(`**${a.score}/${a.max}**, accuracy ${Math.round(acc * 100)}% on ${attempted} attempted.`);
  const fixes: string[] = [];
  if (lostNeg > 0) fixes.push(`Negatives cost you **${lostNeg} marks**. ${acc < 0.6 ? "Below 60% accuracy, stop guessing: attempt only what you can eliminate down to two." : "Re-check before you lock an answer."}`);
  if (a.skipped > a.questions.length * 0.3) fixes.push(`You skipped ${a.skipped}. Revisit those topics before the next test.`);
  if (worst && worst.acc < 0.6) fixes.push(`Weakest here: **${topicName(m, worst.id)}** (${worst.c}/${worst.n}). Learn it, then drill it.`);
  if (allowance && a.durationSec > 0 && avgT > allowance) fixes.push(`Pace: ${Math.round(avgT)}s per question against ${Math.round(allowance)}s allowed. Slowest on ${topicName(m, slowest.id)}.`);
  if (!fixes.length) fixes.push("Clean paper. Raise the difficulty next time.");
  out.push(fixes.map((f, i) => `${i + 1}. ${f}`).join("\n"));
  out.push("_Retry your mistakes now while they're fresh. It's free._");
  return out.join("\n\n");
}
