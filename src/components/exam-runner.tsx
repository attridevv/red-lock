"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Flag, Grid3x3, Maximize, X } from "lucide-react";
import { isCorrect } from "@/lib/engine";
import type { Answer, Question } from "@/lib/store";
import { Inline, Markdown } from "./markdown";
import { NarrateButton } from "./ui";

export type FinishPayload = { answers: Answer[]; timePerQ: number[]; usedSec: number; focusLost: number };

type Props = {
  title: string;
  questions: Question[];
  durationSec: number | null;
  marking: { correct: number; wrong: number; unattempted: number };
  mode: "exam" | "practice";
  onFinish: (p: FinishPayload) => void;
  onQuit: () => void;
};

const fmt = (sec: number) => {
  const s = Math.max(0, Math.floor(sec));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  return (h ? `${h}:${String(m).padStart(2, "0")}` : String(m).padStart(2, "0")) + `:${String(x).padStart(2, "0")}`;
};

export function ExamRunner(p: Props) {
  const n = p.questions.length;
  const [idx, setIdx] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>(() => Array(n).fill(null));
  const [draft, setDraft] = useState<Answer>(null);
  const [marked, setMarked] = useState<boolean[]>(() => Array(n).fill(false));
  const [visited, setVisited] = useState<boolean[]>(() => Array.from({ length: n }, (_, i) => i === 0));
  const [revealed, setRevealed] = useState<boolean[]>(() => Array(n).fill(false));
  const [elapsed, setElapsed] = useState(0);
  const [palette, setPalette] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [focusLost, setFocusLost] = useState(0);
  const timePerQ = useRef<number[]>(Array(n).fill(0));
  const lastTick = useRef(0);
  const finished = useRef(false);
  const exam = p.mode === "exam";
  const q = p.questions[idx];
  const sections = useMemo(() => [...new Set(p.questions.map((x) => x.section).filter(Boolean))] as string[], [p.questions]);

  const finish = useCallback(
    (ans: Answer[]) => {
      if (finished.current) return;
      finished.current = true;
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
      p.onFinish({ answers: ans, timePerQ: timePerQ.current.map((t) => Math.round(t)), usedSec: Math.round(elapsed), focusLost });
    },
    [p, elapsed, focusLost],
  );

  // Clock: one tick per second, time is charged to the question on screen.
  useEffect(() => {
    lastTick.current = performance.now();
    const t = setInterval(() => {
      const now = performance.now();
      const dt = (now - lastTick.current) / 1000;
      lastTick.current = now;
      timePerQ.current[idx] += dt;
      setElapsed((e) => e + dt);
    }, 1000);
    return () => clearInterval(t);
  }, [idx]);

  const remaining = p.durationSec != null ? p.durationSec - elapsed : null;
  useEffect(() => {
    if (remaining != null && remaining <= 0) finish(exam ? commitDraft() : answers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  // Exam atmosphere: count every time the candidate leaves the window, warn before closing.
  useEffect(() => {
    if (!exam) return;
    const onVis = () => document.visibilityState === "hidden" && setFocusLost((c) => c + 1);
    const onUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("beforeunload", onUnload);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("beforeunload", onUnload);
    };
  }, [exam]);

  function commitDraft(): Answer[] {
    const next = answers.map((a, i) => (i === idx ? draft : a));
    setAnswers(next);
    return next;
  }

  function go(i: number) {
    if (i < 0 || i >= n) return;
    const saved = exam ? commitDraft() : answers;
    setDraft(saved[i]);
    setVisited((v) => (v[i] ? v : v.map((x, k) => (k === i ? true : x))));
    setIdx(i);
    setPalette(false);
  }

  function choose(opt: number) {
    if (!exam && revealed[idx]) return;
    if (q.type === "multi") {
      const cur = Array.isArray(draft) ? draft : [];
      const next = cur.includes(opt) ? cur.filter((x) => x !== opt) : [...cur, opt].sort();
      setDraft(next.length ? next : null);
      if (!exam) setAnswers((a) => a.map((x, i) => (i === idx ? (next.length ? next : null) : x)));
    } else {
      setDraft([opt]);
      if (!exam) setAnswers((a) => a.map((x, i) => (i === idx ? [opt] : x)));
    }
  }

  function setNumeric(v: string) {
    const num = v.trim() === "" || isNaN(Number(v)) ? null : Number(v);
    setDraft(num);
    if (!exam) setAnswers((a) => a.map((x, i) => (i === idx ? num : x)));
  }

  // Keyboard: 1-4 pick, ←/→ move, M mark.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.tagName === "INPUT" || confirm) return;
      if (/^[1-6]$/.test(e.key) && q.options.length >= Number(e.key)) choose(Number(e.key) - 1);
      else if (e.key === "ArrowRight") go(idx + 1);
      else if (e.key === "ArrowLeft") go(idx - 1);
      else if (exam && e.key.toLowerCase() === "m") setMarked((m) => m.map((x, i) => (i === idx ? !x : x)));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  const status = (i: number) => {
    const a = i === idx && exam ? draft : answers[i];
    const has = a !== null && !(Array.isArray(a) && !a.length);
    if (marked[i] && has) return "answered-marked";
    if (marked[i]) return "marked";
    if (has) return "answered";
    if (visited[i]) return "not-answered";
    return "not-visited";
  };
  const counts = p.questions.reduce<Record<string, number>>((c, _, i) => ((c[status(i)] = (c[status(i)] ?? 0) + 1), c), {});
  const answeredCount = (counts["answered"] ?? 0) + (counts["answered-marked"] ?? 0);
  const curAns = exam ? draft : answers[idx];
  const shown = !exam && revealed[idx];
  const verdict = shown ? isCorrect(q, answers[idx]) : null;
  const low = remaining != null && remaining < 300;

  const Palette = (
    <div className="flex h-full flex-col">
      <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 border-b border-line p-3 text-[11.5px] text-mute">
        <Legend cls="pal-answered" label={`Answered ${counts["answered"] ?? 0}`} />
        <Legend cls="pal-not-answered" label={`Not answered ${counts["not-answered"] ?? 0}`} />
        <Legend cls="pal-not-visited" label={`Not visited ${counts["not-visited"] ?? 0}`} />
        <Legend cls="pal-marked" label={`Marked ${counts["marked"] ?? 0}`} />
        <Legend cls="pal-answered-marked" label={`Answered + marked ${counts["answered-marked"] ?? 0}`} />
      </div>
      <div className="scroll-thin flex-1 overflow-y-auto p-3">
        {(sections.length ? sections : [""]).map((sec) => (
          <div key={sec || "all"} className="mb-3">
            {sec && <div className="label mb-2">{sec}</div>}
            <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-5">
              {p.questions.map((qq, i) =>
                !sec || qq.section === sec ? (
                  <button
                    key={i}
                    onClick={() => go(i)}
                    className={`pal pal-${exam ? status(i) : !revealed[i] ? (visited[i] ? "not-answered" : "not-visited") : isCorrect(qq, answers[i]) ? "answered" : "wrong"} ${i === idx ? "ring-2 ring-bone" : ""}`}
                    aria-label={`Question ${i + 1}`}
                  >
                    {i + 1}
                  </button>
                ) : null,
              )}
            </div>
          </div>
        ))}
      </div>
      {exam && (
        <div className="border-t border-line p-3">
          <button className="btn btn-red w-full" onClick={() => { commitDraft(); setConfirm(true); }}>Submit test</button>
        </div>
      )}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[60] flex flex-col bg-ink text-bone">
      <style>{`
        .pal{height:2.25rem;border-radius:7px;font:600 12.5px var(--font-mono);display:grid;place-items:center;border:1px solid var(--color-line);background:var(--color-panel-2);color:var(--color-mute)}
        .pal-answered{background:#0f5132;border-color:#34d399;color:#d1fae5}
        .pal-wrong{background:#5b0d17;border-color:#e3172e;color:#ffd5da}
        .pal-not-answered{background:#3a0a10;border-color:#e3172e80;color:#ffb3bc}
        .pal-marked{background:#2e1a5c;border-color:#8b5cf6;color:#e9ddff}
        .pal-answered-marked{background:#2e1a5c;border-color:#34d399;color:#e9ddff;box-shadow:inset 0 -3px 0 #34d399}
      `}</style>

      {/* Header */}
      <header className="flex h-14 shrink-0 items-center gap-3 border-b border-line px-3 sm:px-5">
        <button className="btn btn-ghost btn-sm" onClick={() => (confirmQuit() ? p.onQuit() : null)} aria-label="Quit"><X className="h-4 w-4" /></button>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{p.title}</div>
          <div className="label truncate text-[9.5px]">{exam ? "Exam mode · CBT" : "Practice mode"} · {answeredCount}/{n} answered</div>
        </div>
        {exam && !document.fullscreenElement && (
          <button className="btn btn-ghost btn-sm hidden sm:inline-flex" onClick={() => void document.documentElement.requestFullscreen?.().catch(() => {})}>
            <Maximize className="h-4 w-4" /> Fullscreen
          </button>
        )}
        <div className={`num rounded-lg border px-3 py-1.5 text-lg font-semibold ${low ? "pulse border-red bg-red/15 text-red-hot" : "border-line"}`} aria-live="off">
          {remaining != null ? fmt(remaining) : fmt(elapsed)}
        </div>
        <button className="btn btn-ghost btn-sm lg:hidden" onClick={() => setPalette(true)} aria-label="Question palette"><Grid3x3 className="h-4 w-4" /></button>
      </header>

      {sections.length > 1 && (
        <div className="scroll-thin flex shrink-0 gap-1 overflow-x-auto border-b border-line px-3 py-2">
          {sections.map((sec) => {
            const first = p.questions.findIndex((x) => x.section === sec);
            return (
              <button key={sec} className="chip shrink-0" data-on={q.section === sec} onClick={() => go(first)}>{sec}</button>
            );
          })}
        </div>
      )}

      <div className="flex min-h-0 flex-1">
        {/* Question */}
        <main className="scroll-thin min-w-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 py-6 sm:px-8">
            <div className="mb-4 flex flex-wrap items-center gap-2 text-xs">
              <span className="display text-2xl text-red">Q{idx + 1}</span>
              <span className="chip">{q.type === "single" ? "Single correct" : q.type === "multi" ? "One or more correct" : "Numerical"}</span>
              <span className="chip num">+{p.marking.correct} / {q.type === "numeric" ? 0 : p.marking.wrong}</span>
              <span className="chip">{q.difficulty}</span>
              {!exam && <span className="chip text-mute">{q.tag}</span>}
              <span className="ml-auto"><NarrateButton text={`Question ${idx + 1}. ${q.stem}. ${q.options.map((o, i) => `Option ${String.fromCharCode(65 + i)}: ${o}`).join(". ")}`} small /></span>
            </div>
            <div className="text-[16.5px]"><Markdown>{q.stem}</Markdown></div>

            {q.type === "numeric" ? (
              <div className="mt-6">
                <label className="label" htmlFor="num-ans">Your answer</label>
                <input
                  id="num-ans"
                  key={idx}
                  inputMode="decimal"
                  className="field num mt-2 max-w-xs text-lg"
                  defaultValue={typeof curAns === "number" ? String(curAns) : ""}
                  onChange={(e) => setNumeric(e.target.value)}
                  disabled={shown}
                  placeholder="Enter a number"
                />
              </div>
            ) : (
              <div className="mt-6 space-y-2.5">
                {q.options.map((o, i) => {
                  const picked = Array.isArray(curAns) && curAns.includes(i);
                  const right = shown && q.correct.includes(i);
                  const wrongPick = shown && picked && !q.correct.includes(i);
                  return (
                    <button
                      key={i}
                      onClick={() => choose(i)}
                      className={`flex w-full items-start gap-3 rounded-xl border p-3.5 text-left transition ${
                        right ? "border-win bg-win/10" : wrongPick ? "border-red bg-red/15" : picked ? "border-red bg-red/10" : "border-line bg-panel hover:border-line-2"
                      }`}
                    >
                      <span className={`num grid h-7 w-7 shrink-0 place-items-center rounded-md border text-sm font-semibold ${picked ? "border-red bg-red text-white" : "border-line-2 text-mute"}`}>
                        {String.fromCharCode(65 + i)}
                      </span>
                      <span className="min-w-0 flex-1 pt-0.5 text-[15.5px]"><Inline>{o}</Inline></span>
                    </button>
                  );
                })}
              </div>
            )}

            {shown && (
              <div className={`rise mt-6 rounded-xl border p-4 ${verdict ? "border-win/50 bg-win/5" : "border-red/50 bg-red/5"}`}>
                <div className={`display mb-2 text-2xl ${verdict ? "text-win" : "text-red-hot"}`}>
                  {verdict ? "Correct." : verdict === null ? "Skipped." : "Wrong."}
                  {q.type === "numeric" && <span className="num ml-2 text-base text-mute">answer: {q.numericAnswer}</span>}
                </div>
                <Markdown>{q.explanation}</Markdown>
              </div>
            )}
          </div>
        </main>

        <aside className="hidden w-72 shrink-0 border-l border-line bg-panel lg:block">{Palette}</aside>
      </div>

      {/* Footer */}
      <footer className="flex shrink-0 items-center gap-2 border-t border-line bg-panel px-3 py-3 sm:px-5">
        <button className="btn btn-ghost btn-sm" onClick={() => go(idx - 1)} disabled={idx === 0}><ChevronLeft className="h-4 w-4" /><span className="hidden sm:inline">Prev</span></button>
        {exam ? (
          <>
            <button className="btn btn-ghost btn-sm" onClick={() => { setDraft(null); setAnswers((a) => a.map((x, i) => (i === idx ? null : x))); }}>Clear</button>
            <button className="btn btn-ghost btn-sm" onClick={() => {
              setMarked((m) => m.map((x, i) => (i === idx ? true : x)));
              if (idx < n - 1) go(idx + 1);
              else commitDraft();
            }}>
              <Flag className="h-4 w-4 text-mark" /> Mark<span className="hidden sm:inline"> & next</span>
            </button>
            <button className="btn btn-red btn-sm ml-auto" onClick={() => (idx < n - 1 ? go(idx + 1) : (commitDraft(), setConfirm(true)))}>
              {idx < n - 1 ? "Save & next" : "Save & submit"} <ChevronRight className="h-4 w-4" />
            </button>
          </>
        ) : (
          <>
            {!shown ? (
              <button className="btn btn-red btn-sm ml-auto" onClick={() => setRevealed((r) => r.map((x, i) => (i === idx ? true : x)))}>
                {curAns === null ? "Skip & reveal" : "Check"}
              </button>
            ) : idx < n - 1 ? (
              <button className="btn btn-red btn-sm ml-auto" onClick={() => go(idx + 1)}>Next <ChevronRight className="h-4 w-4" /></button>
            ) : (
              <button className="btn btn-red btn-sm ml-auto" onClick={() => finish(answers)}>Finish & see report</button>
            )}
          </>
        )}
      </footer>

      {palette && (
        <div className="fixed inset-0 z-[70] bg-ink/70 lg:hidden" onClick={() => setPalette(false)}>
          <div className="absolute inset-y-0 right-0 w-80 max-w-[88vw] border-l border-line bg-panel" onClick={(e) => e.stopPropagation()}>{Palette}</div>
        </div>
      )}

      {confirm && (
        <div className="fixed inset-0 z-[80] grid place-items-center bg-ink/80 p-4">
          <div className="card w-full max-w-md p-6">
            <div className="display text-3xl">Submit the test?</div>
            <div className="mt-4 grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-line p-2"><div className="num text-2xl text-win">{answeredCount}</div><div className="label">answered</div></div>
              <div className="rounded-lg border border-line p-2"><div className="num text-2xl text-mark">{(counts["marked"] ?? 0) + (counts["answered-marked"] ?? 0)}</div><div className="label">marked</div></div>
              <div className="rounded-lg border border-line p-2"><div className="num text-2xl text-red-hot">{n - answeredCount}</div><div className="label">left</div></div>
            </div>
            {remaining != null && remaining > 60 && <p className="mt-4 text-sm text-mute">{fmt(remaining)} still on the clock. Toppers use every second to re-check.</p>}
            <div className="mt-5 flex gap-2">
              <button className="btn btn-ghost flex-1" onClick={() => setConfirm(false)}>Back to paper</button>
              <button className="btn btn-red flex-1" onClick={() => finish(answers)}>Submit</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  function confirmQuit() {
    return window.confirm(exam ? "Quit this exam? Nothing will be scored." : "Leave practice? Answers so far won't be saved.");
  }
}

function Legend({ cls, label }: { cls: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <i className={`pal ${cls} !h-3.5 !w-3.5 !rounded-[3px]`} />
      {label}
    </span>
  );
}
