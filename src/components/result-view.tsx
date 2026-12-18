"use client";
import Link from "next/link";
import { useState } from "react";
import { RotateCcw, Skull, Sparkles, Trophy } from "lucide-react";
import { attemptSummary, isCorrect, latestCutoff, localDebrief, topicName } from "@/lib/engine";
import { useCtx, useStreamText } from "@/lib/hooks";
import { setState, useMission, type Attempt } from "@/lib/store";
import { Inline, Markdown } from "./markdown";
import { ErrorBox, NarrateButton, Spinner, useAIStatus } from "./ui";

const mmss = (s: number) => `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, "0")}s`;

export function ResultView({ a, onRetryWrong, focusLost }: { a: Attempt; onRetryWrong?: () => void; focusLost?: number }) {
  const m = useMission()!;
  const ctx = useCtx();
  const ai = useAIStatus();
  const d = m.dossier;
  const { acc, pct } = attemptSummary(a);
  const total = d?.pattern.totalMarks ?? a.max;
  const scaled = Math.round(Math.max(0, pct) * total);
  const cut = latestCutoff(m);
  const target = d?.targetMarks ?? null;
  // Only a mock in the real pattern is judged against the cutoff; a drill is judged on accuracy.
  const cleared = a.kind === "mock" && cut.marks != null ? scaled >= cut.marks : null;
  const safe = a.kind === "mock" && target != null ? scaled >= target : null;
  const [filter, setFilter] = useState<"all" | "wrong" | "skipped" | "correct">("wrong");

  // Per-topic breakdown.
  const byTopic: Record<string, { c: number; n: number; t: number }> = {};
  a.questions.forEach((q, i) => {
    const o = (byTopic[q.topicId] ??= { c: 0, n: 0, t: 0 });
    o.n++;
    o.t += a.timePerQ[i] ?? 0;
    if (isCorrect(q, a.answers[i])) o.c++;
  });

  // Debrief: a free one from the numbers; Claude's critic only on request (saved on the attempt).
  const st = useStreamText();
  async function debrief() {
    if (!ctx) return;
    const wrong = a.questions
      .map((q, i) => ({ q, i, r: isCorrect(q, a.answers[i]) }))
      .filter((x) => x.r !== true)
      .slice(0, 25)
      .map((x) => `Q${x.i + 1} [${topicName(m, x.q.topicId)}, ${x.q.difficulty}] ${x.r === null ? "SKIPPED" : "WRONG"} after ${Math.round(a.timePerQ[x.i] ?? 0)}s: ${x.q.stem.slice(0, 200)}`)
      .join("\n");
    const extra = `Test: ${a.title} (${a.kind}). Score ${a.score}/${a.max} = ${scaled}/${total} scaled. ${a.correct} correct, ${a.wrong} wrong, ${a.skipped} skipped. Accuracy ${Math.round(acc * 100)}%. Time used ${mmss(a.usedSec)} of ${a.durationSec ? mmss(a.durationSec) : "untimed"}.${focusLost ? ` Left the exam window ${focusLost} times.` : ""}\nTopic breakdown: ${Object.entries(byTopic).map(([id, o]) => `${topicName(m, id)} ${o.c}/${o.n}`).join("; ")}\nMissed questions:\n${wrong || "none"}`;
    const text = await st.run("/api/coach", { ctx, mode: "debrief", messages: [], extra });
    if (text) setState((x) => ({ ...x, attempts: x.attempts.map((y) => (y.id === a.id ? { ...y, debrief: text } : y)) }));
  }
  const isAI = Boolean(st.busy || st.text || a.debrief);
  const debriefText = st.busy || st.text ? st.text : a.debrief || localDebrief(a, m);

  const rows = a.questions.map((q, i) => ({ q, i, r: isCorrect(q, a.answers[i]) })).filter((x) =>
    filter === "all" ? true : filter === "wrong" ? x.r === false : filter === "skipped" ? x.r === null : x.r === true,
  );

  return (
    <div className="space-y-6">
      <section className={`${cleared === false ? "card-hot" : "card"} rise relative overflow-hidden p-6`}>
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <div className="label">{a.kind === "mock" ? "Mock result" : "Drill result"} · {a.title}</div>
            <div className="mt-2 flex items-baseline gap-3">
              <span className="display text-7xl">{a.score}</span>
              <span className="num text-xl text-mute">/ {a.max}</span>
            </div>
            {a.kind === "mock" && total !== a.max && <div className="num mt-1 text-sm text-mute">≈ {scaled} / {total} on the real paper</div>}
          </div>
          <div className="text-right">
            {cleared != null ? (
              <div className={`display flex items-center gap-2 text-4xl ${safe ? "text-win" : cleared ? "text-warn" : "text-red"}`}>
                {safe ? <Trophy className="h-8 w-8" /> : cleared ? null : <Skull className="h-8 w-8" />}
                {safe ? "Safe. Clear." : cleared ? "On the line" : "Below the line"}
              </div>
            ) : (
              <div className={`display text-4xl ${acc >= 0.75 ? "text-win" : acc >= 0.5 ? "text-warn" : "text-red"}`}>{acc >= 0.75 ? "Strong" : acc >= 0.5 ? "Shaky" : "Not good enough"}</div>
            )}
            <div className="num mt-1 text-sm text-mute">
              {a.kind === "mock" ? <>{cut.marks != null && <>cutoff {cut.marks}</>}{target != null && <> · target {target}</>}</> : <>accuracy {Math.round(acc * 100)}%</>}
            </div>
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-5">
          <Mini k="Correct" v={a.correct} c="text-win" />
          <Mini k="Wrong" v={a.wrong} c="text-red-hot" />
          <Mini k="Skipped" v={a.skipped} />
          <Mini k="Accuracy" v={`${Math.round(acc * 100)}%`} />
          <Mini k="Time" v={mmss(a.usedSec)} />
        </div>
        {focusLost ? <p className="mt-3 text-xs text-warn">You left the exam window {focusLost} time{focusLost > 1 ? "s" : ""}. In the hall, there is nowhere to go.</p> : null}
      </section>

      <section className="card p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <div className="label">The critic&apos;s debrief{isAI ? " · Claude" : " · free"}</div>
          <div className="flex gap-2">
            {debriefText && <NarrateButton text={debriefText} small />}
            {!st.busy && ai && !isAI && (
              <button className="btn btn-ghost btn-sm" onClick={() => void debrief()} title="Uses a little of your Claude credit">
                <Sparkles className="h-3.5 w-3.5" /> Deep debrief (Claude)
              </button>
            )}
          </div>
        </div>
        {st.error && <ErrorBox msg={st.error} onRetry={() => void debrief()} />}
        {st.busy && !st.text ? <Spinner label="Reading your mistakes…" /> : <div className={st.busy ? "caret" : ""}><Markdown>{debriefText}</Markdown></div>}
      </section>

      <section className="card p-5">
        <div className="label mb-3">By topic</div>
        <div className="space-y-2.5">
          {Object.entries(byTopic).sort((x, y) => x[1].c / x[1].n - y[1].c / y[1].n).map(([id, o]) => (
            <div key={id} className="grid grid-cols-[1fr_auto] items-center gap-3 text-sm sm:grid-cols-[1fr_160px_auto_auto]">
              <Link href={`/learn?t=${id}`} className="truncate hover:text-red-hot">{topicName(m, id)}</Link>
              <div className="bar hidden sm:block"><i style={{ width: `${(o.c / o.n) * 100}%`, background: o.c / o.n >= 0.7 ? "#34d399" : o.c / o.n >= 0.4 ? "#f5b301" : "#e3172e" }} /></div>
              <span className="num text-mute">{o.c}/{o.n}</span>
              <span className="num hidden text-xs text-dim sm:inline">{Math.round(o.t / o.n)}s/q</span>
            </div>
          ))}
        </div>
        <div className="mt-5 flex flex-wrap gap-2">
          {onRetryWrong && a.wrong + a.skipped > 0 && <button className="btn btn-red btn-sm" onClick={onRetryWrong}><RotateCcw className="h-4 w-4" /> Retry my mistakes</button>}
          <Link href="/quiz" className="btn btn-ghost btn-sm">New drill</Link>
          <Link href="/stats" className="btn btn-ghost btn-sm">Evaluator report</Link>
        </div>
      </section>

      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="label">Review</div>
          <div className="flex gap-1">
            {(["wrong", "skipped", "correct", "all"] as const).map((f) => (
              <button key={f} className="chip capitalize" data-on={filter === f} onClick={() => setFilter(f)}>{f}</button>
            ))}
          </div>
        </div>
        {rows.length === 0 && <p className="text-sm text-mute">Nothing here.</p>}
        <div className="space-y-4">
          {rows.map(({ q, i, r }) => (
            <details key={i} className="rounded-xl border border-line bg-panel-2 p-4" open={rows.length <= 3}>
              <summary className="flex cursor-pointer list-none items-start gap-3">
                <span className={`num mt-0.5 shrink-0 rounded px-1.5 text-xs font-bold ${r ? "bg-win/20 text-win" : r === null ? "bg-line text-mute" : "bg-red/20 text-red-hot"}`}>Q{i + 1}</span>
                <span className="line-clamp-2 min-w-0 flex-1 text-sm">{q.stem.replace(/[$*_`#>]/g, "")}</span>
                <span className="num shrink-0 text-xs text-dim">{Math.round(a.timePerQ[i] ?? 0)}s</span>
              </summary>
              <div className="mt-3 border-t border-line pt-3">
                <Markdown>{q.stem}</Markdown>
                {q.type !== "numeric" ? (
                  <ul className="mt-3 space-y-1.5">
                    {q.options.map((o, k) => {
                      const picked = Array.isArray(a.answers[i]) && (a.answers[i] as number[]).includes(k);
                      const right = q.correct.includes(k);
                      return (
                        <li key={k} className={`flex gap-2 rounded-lg border px-3 py-2 text-sm ${right ? "border-win/60 bg-win/10" : picked ? "border-red/60 bg-red/10" : "border-line"}`}>
                          <span className="num font-semibold">{String.fromCharCode(65 + k)}</span>
                          <span className="min-w-0 flex-1"><Inline>{o}</Inline></span>
                          {picked && <span className="label">yours</span>}
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="num mt-3 text-sm">Your answer: {String(a.answers[i] ?? "—")} · Correct: <span className="text-win">{q.numericAnswer}</span></p>
                )}
                <div className="mt-4 rounded-lg border border-line bg-ink/50 p-3"><Markdown>{q.explanation}</Markdown></div>
              </div>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}

function Mini({ k, v, c }: { k: string; v: React.ReactNode; c?: string }) {
  return (
    <div className="rounded-xl border border-line bg-ink/40 p-3">
      <div className="label">{k}</div>
      <div className={`num mt-1 text-xl font-semibold ${c ?? ""}`}>{v}</div>
    </div>
  );
}
