"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Timer } from "lucide-react";
import { ExamRunner, type FinishPayload } from "@/components/exam-runner";
import { ResultView } from "@/components/result-view";
import { ErrorBox, FireLine, PageHead, useAIStatus } from "@/components/ui";
import { allowedTypes, generateQuestions, saveAttempt, seenStems, toTopicIn } from "@/lib/actions";
import { latestCutoff, marking } from "@/lib/engine";
import { useCtx } from "@/lib/hooks";
import { speak } from "@/lib/speech";
import { getState, useMission, useStore, type Attempt, type Mission, type Question } from "@/lib/store";

export default function MockPage() {
  return (
    <Suspense>
      <Mock />
    </Suspense>
  );
}

type Len = "full" | "half" | "mini" | "section";
const MAX_Q = 90;

function topicsForSection(m: Mission, section: string) {
  const all = m.dossier!.topics;
  const s = section.toLowerCase();
  const hit = all.filter((t) => s.includes(t.subject.toLowerCase()) || t.subject.toLowerCase().includes(s));
  return hit.length ? hit : all;
}

function blueprint(m: Mission, len: Len, sectionName: string | null) {
  const d = m.dossier!;
  const totalQ = d.pattern.totalQuestions || 50;
  const secs = d.pattern.sections.length ? d.pattern.sections : [{ name: "Paper", questions: totalQ, marks: d.pattern.totalMarks, note: "" }];
  const want = len === "full" ? Math.min(MAX_Q, totalQ) : len === "half" ? Math.min(MAX_Q, Math.round(totalQ / 2)) : len === "mini" ? Math.min(20, totalQ) : 0;
  let plan: { name: string; n: number }[];
  if (len === "section") {
    const sec = secs.find((x) => x.name === sectionName) ?? secs[0];
    plan = [{ name: sec.name, n: Math.min(MAX_Q, sec.questions || 20) }];
  } else {
    const sum = secs.reduce((t, x) => t + (x.questions || 1), 0);
    plan = secs.map((x) => ({ name: x.name, n: Math.max(1, Math.round((want * (x.questions || 1)) / sum)) }));
  }
  const n = plan.reduce((t, x) => t + x.n, 0);
  const durationSec = Math.round((d.pattern.durationMin * 60 * n) / totalQ);
  return { plan, n, durationSec };
}

function Mock() {
  const m = useMission();
  const s = useStore();
  const ctx = useCtx();
  const ai = useAIStatus();
  const params = useSearchParams();
  const [len, setLen] = useState<Len>(params.get("len") === "mini" ? "mini" : "full");
  const [section, setSection] = useState<string | null>(null);
  const [diff, setDiff] = useState("exactly real exam level, with the usual 2-3 brutal questions");
  const [stage, setStage] = useState<"setup" | "loading" | "rules" | "count" | "run" | "result">("setup");
  const [paper, setPaper] = useState<{ qs: Question[]; durationSec: number; title: string } | null>(null);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ a: Attempt; focusLost: number } | null>(null);
  const [count, setCount] = useState(3);

  useEffect(() => {
    if (stage !== "count") return;
    if (count === 3) speak("The paper opens in three.");
    const t = setTimeout(() => {
      if (count <= 1) {
        speak("Your time starts now.");
        setStage("run");
      } else setCount(count - 1);
    }, 1000);
    return () => clearTimeout(t);
  }, [stage, count]);

  if (!m) return null;
  if (!m.dossier)
    return (
      <>
        <PageHead kicker="Simulator" title="Mock exam" />
        <div className="card p-6 text-sm text-mute">Run <Link className="text-red-hot underline" href="/recon?auto=1">recon</Link> first. The mock is built in the real pattern.</div>
      </>
    );
  const d = m.dossier;
  const bp = blueprint(m, len, section);
  const mocks = s.attempts.filter((a) => a.missionId === m.id && a.kind === "mock").sort((a, b) => b.at.localeCompare(a.at));
  const cut = latestCutoff(m);

  async function build() {
    if (!ctx || !m) return;
    setStage("loading");
    setError(null);
    setProgress(0);
    const done: Record<string, number> = {};
    try {
      const parts = await Promise.all(
        bp.plan.map((sec) => {
          const tps = topicsForSection(m, sec.name);
          return generateQuestions({
            ctx,
            topics: tps.map(toTopicIn),
            count: sec.n,
            difficulty: diff,
            types: allowedTypes(m),
            avoid: seenStems(getState(), m.id, tps.map((t) => t.id)),
            section: bp.plan.length > 1 || len === "section" ? sec.name : undefined,
            onProgress: (x) => {
              done[sec.name] = x;
              setProgress(Object.values(done).reduce((a, b) => a + b, 0) / bp.n);
            },
          });
        }),
      );
      const qs = parts.flat();
      if (qs.length < Math.min(5, bp.n)) throw new Error("The paper came back too short. Try again.");
      const label = len === "full" ? "Full mock" : len === "half" ? "Half mock" : len === "mini" ? "Mini mock" : `Sectional: ${bp.plan[0].name}`;
      setPaper({ qs, durationSec: Math.round((bp.durationSec * qs.length) / bp.n), title: `${d.examName} · ${label}` });
      setStage("rules");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setStage("setup");
    }
  }

  function onFinish(p: FinishPayload) {
    if (!paper || !m) return;
    const a = saveAttempt(m, "mock", paper.title, paper.qs, p, paper.durationSec);
    setResult({ a, focusLost: p.focusLost });
    setStage("result");
    window.scrollTo(0, 0);
  }

  if (stage === "run" && paper)
    return <ExamRunner title={paper.title} questions={paper.qs} durationSec={paper.durationSec} marking={marking(m)} mode="exam" onFinish={onFinish} onQuit={() => setStage("setup")} />;

  if (stage === "count")
    return (
      <div className="fixed inset-0 z-[60] grid place-items-center bg-ink">
        <div className="text-center">
          <div className="label">The paper opens in</div>
          <div className="display mt-4 text-[10rem] leading-none text-red">{Math.max(count, 1)}</div>
        </div>
      </div>
    );

  if (stage === "result" && result)
    return (
      <div>
        <PageHead kicker="Simulator · report" title="Mock verdict" right={<button className="btn btn-ghost btn-sm" onClick={() => setStage("setup")}>Back to mocks</button>} />
        <ResultView a={result.a} focusLost={result.focusLost} />
      </div>
    );

  if (stage === "loading")
    return (
      <div className="mx-auto mt-16 max-w-lg text-center">
        <Timer className="mx-auto h-10 w-10 text-red pulse" />
        <div className="display mt-5 text-3xl">Printing your paper</div>
        <p className="num mt-2 text-sm text-mute">{bp.n} questions · {bp.plan.length} section{bp.plan.length > 1 ? "s" : ""}</p>
        <FireLine />
        <div className="bar mx-auto mt-6 max-w-xs"><i style={{ width: `${Math.max(5, progress * 100)}%` }} /></div>
        <p className="mt-3 text-xs text-dim">A full paper takes a minute or two to set.</p>
      </div>
    );

  if (stage === "rules" && paper) {
    const mk = marking(m);
    return (
      <div className="mx-auto max-w-2xl">
        <PageHead kicker="Instructions to candidates" title={paper.title} />
        <section className="card space-y-4 p-6 text-[15px]">
          <ol className="list-decimal space-y-2 pl-5 text-bone/90">
            <li>The paper has <b className="num">{paper.qs.length}</b> questions. You have <b className="num">{Math.round(paper.durationSec / 60)} minutes</b>. The clock does not stop.</li>
            <li>Marking: <span className="num text-win">+{mk.correct}</span> correct, <span className="num text-red-hot">{mk.wrong}</span> wrong, <span className="num">{mk.unattempted}</span> unattempted. Numerical answers carry no negative marking.</li>
            <li>The palette on the right shows every question. Green is answered, red is not answered, purple is marked for review.</li>
            <li>Keys: <span className="num">1–4</span> pick an option, <span className="num">← →</span> move between questions, <span className="num">M</span> marks for review.</li>
            <li>Fullscreen is strongly recommended. Every time you leave the window, it&apos;s recorded.</li>
            <li>At zero the paper submits itself.</li>
          </ol>
          {cut.label && <div className="rounded-lg border border-red/40 bg-red/10 p-3 text-sm">The line to beat: <b>{cut.label}</b>. Safe target: <b className="num">{d.targetMarks}/{d.pattern.totalMarks}</b>.</div>}
          <div className="flex gap-2 pt-2">
            <button className="btn btn-ghost" onClick={() => setStage("setup")}>Not now</button>
            <button
              className="btn btn-red flex-1"
              onClick={() => {
                void document.documentElement.requestFullscreen?.().catch(() => {});
                setCount(3);
                setStage("count");
              }}
            >
              I am ready. Start.
            </button>
          </div>
        </section>
      </div>
    );
  }

  return (
    <div>
      <PageHead kicker="Simulator" title="Mock exam" sub="A fresh paper in the real pattern, real timing and real marking, run in a computer-based-test interface. Treat it like the real thing; it's the only way it pays off in the hall." />
      {error && <div className="mb-5"><ErrorBox msg={error} onRetry={() => void build()} /></div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="card space-y-6 p-5">
          <div>
            <div className="label mb-2">Paper length</div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {([["full", "Full", "Exam day"], ["half", "Half", "Midweek"], ["mini", "Mini", "Sprint"], ["section", "Sectional", "One section"]] as const).map(([k, t, sub]) => (
                <button key={k} className={`rounded-xl border p-3 text-left ${len === k ? "border-red bg-red/10" : "border-line"}`} onClick={() => setLen(k)}>
                  <div className="font-semibold">{t}</div>
                  <div className="text-xs text-mute">{sub}</div>
                </button>
              ))}
            </div>
            {len === "section" && (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {d.pattern.sections.map((x) => <button key={x.name} className="chip" data-on={(section ?? d.pattern.sections[0]?.name) === x.name} onClick={() => setSection(x.name)}>{x.name}</button>)}
              </div>
            )}
          </div>
          <div>
            <div className="label mb-2">Paper setter&apos;s mood</div>
            <div className="flex flex-wrap gap-1.5">
              {[
                ["Real exam", "exactly real exam level, with the usual 2-3 brutal questions"],
                ["Tough year", "like the toughest year this exam has had"],
                ["Brutal", "harder than the real exam: built to break you so the real one feels easy"],
              ].map(([k, v]) => <button key={k} className="chip" data-on={diff === v} onClick={() => setDiff(v)}>{k}</button>)}
            </div>
          </div>
          <div className="rounded-xl border border-line bg-ink/40 p-4">
            <div className="num text-3xl font-semibold">{bp.n} <span className="text-base text-mute">questions</span> · {Math.round(bp.durationSec / 60)} <span className="text-base text-mute">min</span></div>
            <div className="mt-2 flex flex-wrap gap-1.5">{bp.plan.map((x) => <span key={x.name} className="chip num text-[11.5px]">{x.name} · {x.n}</span>)}</div>
            {len === "full" && (d.pattern.totalQuestions || 0) > MAX_Q && <p className="mt-2 text-xs text-mute">Capped at {MAX_Q} questions; the time is scaled to match.</p>}
          </div>
          <button className="btn btn-red w-full py-3.5 text-base" disabled={!ai} onClick={() => void build()}><Timer className="h-4 w-4" /> Set a new paper (Claude)</button>
        </section>

        <aside className="card p-5">
          <div className="label mb-1">Mock history</div>
          <p className="mb-3 text-xs text-mute">Re-sitting an old paper is free. A new paper uses credit.</p>
          {mocks.length === 0 ? <p className="text-sm text-mute">No mocks yet. The first one always hurts. Take it.</p> : (
            <ul className="space-y-2 text-sm">
              {mocks.slice(0, 12).map((a) => {
                const scaled = Math.round((Math.max(0, a.score) / (a.max || 1)) * d.pattern.totalMarks);
                const ok = cut.marks != null ? scaled >= cut.marks : null;
                return (
                  <li key={a.id}>
                    <div className="flex items-center gap-2">
                      <button className="flex min-w-0 flex-1 items-center gap-2 text-left hover:text-red-hot" onClick={() => { setResult({ a, focusLost: 0 }); setStage("result"); }}>
                        <span className={`h-2 w-2 shrink-0 rounded-full ${ok === null ? "bg-dim" : ok ? "bg-win" : "bg-red"}`} />
                        <span className="min-w-0 flex-1 truncate">{new Date(a.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })} · {a.title.split("·").pop()}</span>
                        <span className="num text-xs">{scaled}/{d.pattern.totalMarks}</span>
                      </button>
                      <button
                        className="chip shrink-0 text-[11px] hover:border-red"
                        title="Sit this paper again. Free, no credit used."
                        onClick={() => {
                          setPaper({ qs: a.questions.map((q) => ({ ...q, id: q.id + "s" })), durationSec: a.durationSec, title: `${a.title.split(" · re-sit")[0]} · re-sit` });
                          setStage("rules");
                        }}
                      >
                        Re-sit
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>
    </div>
  );
}
