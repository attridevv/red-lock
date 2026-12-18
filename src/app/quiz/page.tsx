"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { Crosshair, Zap } from "lucide-react";
import { ExamRunner, type FinishPayload } from "@/components/exam-runner";
import { ResultView } from "@/components/result-view";
import { ErrorBox, FireLine, PageHead, masteryColor, useAIStatus } from "@/components/ui";
import { allowedTypes, generateQuestions, mistakesBank, saveAttempt, seenStems, toTopicIn } from "@/lib/actions";
import { attemptSummary, isCorrect, marking, pct, weakest } from "@/lib/engine";
import { useCtx, useMastery } from "@/lib/hooks";
import { getState, useMission, useStore, type Attempt, type Question } from "@/lib/store";

export default function QuizPage() {
  return (
    <Suspense>
      <Quiz />
    </Suspense>
  );
}

const DIFFS = { mixed: "30% easy, 50% exam-level, 20% hard", easy: "mostly easy, concept-building", exam: "exactly real exam level", brutal: "the hardest questions this exam has ever asked, and harder" } as const;

function Quiz() {
  const m = useMission();
  const s = useStore();
  const mm = useMastery();
  const ctx = useCtx();
  const ai = useAIStatus();
  const params = useSearchParams();
  const topics = useMemo(() => m?.dossier?.topics ?? [], [m]);
  const [picked, setPicked] = useState<string[]>(() => (params.get("t") ? [params.get("t")!] : []));
  const [count, setCount] = useState(10);
  const [diff, setDiff] = useState<keyof typeof DIFFS>("mixed");
  const [mode, setMode] = useState<"practice" | "exam">("exam");
  const [stage, setStage] = useState<"setup" | "loading" | "run" | "result">("setup");
  const [qs, setQs] = useState<Question[]>([]);
  const [result, setResult] = useState<{ a: Attempt; focusLost: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState(0);
  const [title, setTitle] = useState("");

  if (!m) return null;
  if (!m.dossier)
    return (
      <>
        <PageHead kicker="Drill" title="Quiz" />
        <div className="card p-6 text-sm text-mute">Run <Link className="text-red-hot underline" href="/recon?auto=1">recon</Link> first.</div>
      </>
    );

  const per = m.dossier.pattern.totalQuestions ? (m.dossier.pattern.durationMin * 60) / m.dossier.pattern.totalQuestions : 90;
  const history = s.attempts.filter((a) => a.missionId === m.id && a.kind === "quiz").sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8);

  async function start(ids = picked, n = count, ttl?: string) {
    if (!ctx || !m?.dossier || !ids.length) return;
    const sel = topics.filter((t) => ids.includes(t.id));
    setTitle(ttl ?? (sel.length === 1 ? sel[0].name : `${sel.length}-topic drill`));
    setStage("loading");
    setError(null);
    setProgress(0);
    try {
      const out = await generateQuestions({
        ctx, topics: sel.map(toTopicIn), count: n, difficulty: DIFFS[diff], types: allowedTypes(m), avoid: seenStems(getState(), m.id, ids),
        onProgress: (d, t) => setProgress(d / t),
      });
      if (!out.length) throw new Error("No usable questions came back. Try again.");
      setQs(out);
      setStage("run");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStage("setup");
    }
  }

  function onFinish(p: FinishPayload) {
    const a = saveAttempt(m!, "quiz", title, qs, p, mode === "exam" ? Math.round(per * qs.length) : 0);
    setResult({ a, focusLost: p.focusLost });
    setStage("result");
    window.scrollTo(0, 0);
  }

  function retryWrong() {
    if (!result) return;
    const missed = result.a.questions.filter((q, i) => isCorrect(q, result.a.answers[i]) !== true);
    setQs(missed.map((q) => ({ ...q, id: q.id + "r" })));
    setTitle(`${result.a.title} · retry`);
    setMode("practice");
    setStage("run");
  }

  if (stage === "run")
    return <ExamRunner title={title} questions={qs} durationSec={mode === "exam" ? Math.round(per * qs.length) : null} marking={marking(m)} mode={mode} onFinish={onFinish} onQuit={() => setStage("setup")} />;

  if (stage === "result" && result)
    return (
      <div>
        <PageHead kicker="Drill · report" title="Verdict" right={<button className="btn btn-ghost btn-sm" onClick={() => setStage("setup")}>New drill</button>} />
        <ResultView a={result.a} focusLost={result.focusLost} onRetryWrong={retryWrong} />
      </div>
    );

  if (stage === "loading")
    return (
      <div className="mx-auto mt-16 max-w-lg text-center">
        <Crosshair className="mx-auto h-10 w-10 animate-spin text-red [animation-duration:3s]" />
        <div className="display mt-5 text-3xl">Setting your paper</div>
        <FireLine />
        <div className="bar mx-auto mt-6 max-w-xs"><i style={{ width: `${Math.max(6, progress * 100)}%` }} /></div>
      </div>
    );

  const bank = mistakesBank(s, m.id, picked);
  function drillBank() {
    const qs = [...bank].sort(() => Math.random() - 0.5).slice(0, count);
    setQs(qs);
    setTitle(`Mistakes bank${picked.length === 1 ? ` · ${topics.find((t) => t.id === picked[0])?.name}` : ""}`);
    setStage("run");
  }
  const weak3 = weakest(m, mm, 3).map((t) => t.id);
  const high = topics.filter((t) => t.yield === "high").map((t) => t.id);
  const subjects = [...new Set(topics.map((t) => t.subject))];

  return (
    <div>
      <PageHead kicker="Drill" title="Quiz" sub="Exam-style questions, written fresh for you every time. Practice mode explains each answer straight away; exam mode is timed and scored with negative marking." />
      {error && <div className="mb-5"><ErrorBox msg={error} onRetry={() => void start()} /></div>}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="card p-5">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="label">Topics · {picked.length} picked</div>
            <div className="flex flex-wrap gap-1.5">
              <button className="chip" onClick={() => setPicked(weak3)}>Weakest 3</button>
              <button className="chip" onClick={() => setPicked(high)}>High yield</button>
              <button className="chip" onClick={() => setPicked(topics.map((t) => t.id))}>Whole syllabus</button>
              {picked.length > 0 && <button className="chip text-mute" onClick={() => setPicked([])}>Clear</button>}
            </div>
          </div>
          <div className="space-y-4">
            {subjects.map((sub) => (
              <div key={sub}>
                <div className="label mb-1.5 text-dim">{sub}</div>
                <div className="flex flex-wrap gap-1.5">
                  {topics.filter((t) => t.subject === sub).map((t) => (
                    <button key={t.id} className="chip" data-on={picked.includes(t.id)} onClick={() => setPicked((p) => (p.includes(t.id) ? p.filter((x) => x !== t.id) : [...p, t.id]))}>
                      <span className="h-1.5 w-1.5 rounded-full" style={{ background: masteryColor(mm[t.id]?.mastery) }} />
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </section>

        <aside className="space-y-4">
          <section className="card space-y-5 p-5">
            <div>
              <div className="label mb-2">Questions</div>
              <div className="flex gap-1.5">{[5, 10, 15, 20, 25].map((n) => <button key={n} className="chip num" data-on={count === n} onClick={() => setCount(n)}>{n}</button>)}</div>
            </div>
            <div>
              <div className="label mb-2">Difficulty</div>
              <div className="flex flex-wrap gap-1.5">{(Object.keys(DIFFS) as (keyof typeof DIFFS)[]).map((k) => <button key={k} className="chip capitalize" data-on={diff === k} onClick={() => setDiff(k)}>{k}</button>)}</div>
            </div>
            <div>
              <div className="label mb-2">Mode</div>
              <div className="grid grid-cols-2 gap-1.5">
                <button className={`rounded-xl border p-3 text-left text-sm ${mode === "exam" ? "border-red bg-red/10" : "border-line"}`} onClick={() => setMode("exam")}>
                  <div className="font-semibold">Exam</div><div className="text-xs text-mute">timed · {Math.round((per * count) / 60)} min</div>
                </button>
                <button className={`rounded-xl border p-3 text-left text-sm ${mode === "practice" ? "border-red bg-red/10" : "border-line"}`} onClick={() => setMode("practice")}>
                  <div className="font-semibold">Practice</div><div className="text-xs text-mute">instant answers</div>
                </button>
              </div>
            </div>
            <button className="btn btn-red w-full py-3" disabled={!picked.length || !ai} onClick={() => void start()}>
              <Zap className="h-4 w-4" /> New questions (Claude)
            </button>
          </section>

          <section className="card-hot p-5">
            <div className="label">Mistakes bank · free</div>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="display text-4xl">{bank.length}</span>
              <span className="text-sm text-mute">question{bank.length === 1 ? "" : "s"} you got wrong or skipped{picked.length ? " in these topics" : ""}</span>
            </div>
            <p className="mt-1 text-xs text-mute">Re-drilling these uses no credit. Get one right and it leaves the bank.</p>
            <button className="btn btn-ghost mt-3 w-full" disabled={!bank.length} onClick={drillBank}>
              Drill {Math.min(count, bank.length) || ""} from the bank
            </button>
          </section>

          {history.length > 0 && (
            <section className="card p-5">
              <div className="label mb-3">Recent drills</div>
              <ul className="space-y-2 text-sm">
                {history.map((a) => (
                  <li key={a.id}>
                    <button className="flex w-full items-center gap-2 text-left hover:text-red-hot" onClick={() => { setResult({ a, focusLost: 0 }); setStage("result"); }}>
                      <span className="min-w-0 flex-1 truncate">{a.title}</span>
                      <span className="num text-xs text-mute">{a.correct}/{a.questions.length}</span>
                      <span className="num w-10 text-right text-xs" style={{ color: masteryColor(attemptSummary(a).acc) }}>{pct(attemptSummary(a).acc)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </div>
  );
}
