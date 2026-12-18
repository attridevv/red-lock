"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { Camera, FileText, Plus, Trash2, X } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { ErrorBox, NarrateButton, PageHead, Spinner, useAIStatus } from "@/components/ui";
import { postJSON } from "@/lib/api";
import { topicName, weakest } from "@/lib/engine";
import { useCtx, useMastery } from "@/lib/hooks";
import type { Grade } from "@/lib/schemas";
import { addXP, markDone, setState, today, uid, useMission, useStore, type Assignment } from "@/lib/store";

export default function AssignmentsPage() {
  return (
    <Suspense>
      <Assignments />
    </Suspense>
  );
}

function Assignments() {
  const m = useMission();
  const s = useStore();
  const mm = useMastery();
  const ctx = useCtx();
  const ai = useAIStatus();
  const params = useSearchParams();
  const [topic, setTopic] = useState(params.get("t") ?? "");
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!m) return null;
  if (!m.dossier)
    return (
      <>
        <PageHead kicker="Written work" title="Assignments" />
        <div className="card p-6 text-sm text-mute">Run <Link className="text-red-hot underline" href="/recon?auto=1">recon</Link> first.</div>
      </>
    );
  const list = s.assignments.filter((a) => a.missionId === m.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const open = list.find((a) => a.id === openId);
  if (open) return <Work a={open} onBack={() => setOpenId(null)} />;

  async function create() {
    if (!ctx || !m?.dossier) return;
    const t = m.dossier.topics.find((x) => x.id === topic) ?? weakest(m, mm, 1)[0];
    setBusy(true);
    setError(null);
    try {
      const r = await postJSON<{ title: string; brief: string; rubric: { criterion: string; marks: number }[]; timeMin: number }>("/api/assignment", { ctx, topic: t });
      const a: Assignment = { id: uid(), missionId: m.id, topicId: t.id, ...r, createdAt: new Date().toISOString() };
      setState((x) => ({ ...x, assignments: [...x.assignments, a] }));
      setOpenId(a.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <PageHead kicker="Written work" title="Assignments" sub="Long-form problems like the hardest part of the paper. Type your answer or photograph your handwritten work; it's graded line by line against a strict rubric." />
      {error && <div className="mb-5"><ErrorBox msg={error} onRetry={() => void create()} /></div>}
      <section className="card mb-6 flex flex-wrap items-center gap-2 p-4">
        <select className="field min-w-0 flex-1" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic for assignment">
          <option value="">My weakest topic</option>
          {m.dossier.topics.map((t) => <option key={t.id} value={t.id}>{t.subject} · {t.name}</option>)}
        </select>
        <button className="btn btn-red" onClick={() => void create()} disabled={busy || !ai}>
          {busy ? <Spinner label="Setting it…" /> : <><Plus className="h-4 w-4" /> New assignment</>}
        </button>
      </section>
      {list.length === 0 ? (
        <div className="card p-6 text-sm text-mute">No assignments yet. One a few times a week shows you what you can actually write under pressure.</div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((a) => (
            <button key={a.id} onClick={() => setOpenId(a.id)} className="card flex items-start gap-3 p-4 text-left hover:border-line-2">
              <FileText className="mt-0.5 h-5 w-5 shrink-0 text-red" />
              <div className="min-w-0 flex-1">
                <div className="font-medium">{a.title}</div>
                <div className="text-xs text-mute">{topicName(m, a.topicId)} · {new Date(a.createdAt).toLocaleDateString()}</div>
              </div>
              {a.grade ? (
                <span className={`num shrink-0 text-sm font-semibold ${a.grade.score / a.grade.maxScore >= 0.7 ? "text-win" : a.grade.score / a.grade.maxScore >= 0.4 ? "text-warn" : "text-red-hot"}`}>
                  {a.grade.score}/{a.grade.maxScore}
                </span>
              ) : <span className="chip text-[11px]">open</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

async function shrink(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function Work({ a, onBack }: { a: Assignment; onBack: () => void }) {
  const m = useMission()!;
  const ctx = useCtx();
  const ai = useAIStatus();
  const [text, setText] = useState(a.submission ?? "");
  const [photos, setPhotos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [started, setStarted] = useState<number | null>(null);
  const [now, setNow] = useState(0);
  const total = a.rubric.reduce((t, r) => t + r.marks, 0);

  useEffect(() => {
    if (started == null) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [started]);
  const left = started != null && now ? a.timeMin * 60 - (now - started) / 1000 : null;

  async function submit() {
    if (!ctx) return;
    setBusy(true);
    setError(null);
    try {
      const grade = await postJSON<Grade>("/api/grade", { ctx, assignment: a, submission: text, images: photos });
      setState((x) => ({ ...x, assignments: x.assignments.map((y) => (y.id === a.id ? { ...y, submission: text, grade } : y)) }));
      markDone(`${today()}:assign:${a.topicId}`);
      addXP(50);
      window.scrollTo(0, 0);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const g = a.grade;
  return (
    <div>
      <PageHead
        kicker={`Assignment · ${topicName(m, a.topicId)}`}
        title={a.title}
        right={
          <>
            <button className="btn btn-ghost btn-sm" onClick={onBack}>All assignments</button>
            <button className="btn btn-ghost btn-sm" aria-label="Delete assignment" onClick={() => { if (confirm("Delete this assignment?")) { setState((x) => ({ ...x, assignments: x.assignments.filter((y) => y.id !== a.id) })); onBack(); } }}><Trash2 className="h-4 w-4" /></button>
          </>
        }
      />

      {g && (
        <section className={`${g.score / g.maxScore >= 0.6 ? "card" : "card-hot"} rise mb-6 p-6`}>
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="label">Evaluator&apos;s verdict</div>
              <div className="mt-2 flex items-baseline gap-2"><span className="display text-6xl">{g.score}</span><span className="num text-lg text-mute">/ {g.maxScore}</span></div>
              <p className="mt-2 max-w-2xl text-lg">{g.verdict}</p>
            </div>
            <NarrateButton text={`${g.verdict}. Gaps: ${g.gaps.join(". ")}. Next: ${g.nextSteps.join(". ")}`} small />
          </div>
          <table className="mt-5 w-full text-sm">
            <tbody>
              {g.rubric.map((r, i) => (
                <tr key={i} className="border-t border-line align-top">
                  <td className="py-2 pr-3">{r.criterion}<div className="text-xs text-mute">{r.comment}</div></td>
                  <td className="num whitespace-nowrap py-2 text-right font-semibold">{r.awarded}/{r.max}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-5 grid gap-4 md:grid-cols-3">
            <List title="What earned marks" items={g.strengths} c="text-win" />
            <List title="Where marks were lost" items={g.gaps} c="text-red-hot" />
            <List title="Next 48 hours" items={g.nextSteps} c="text-bone" />
          </div>
          <details className="mt-5 rounded-xl border border-line bg-ink/40 p-4">
            <summary className="cursor-pointer font-semibold">Model full-marks answer</summary>
            <div className="mt-3"><Markdown>{g.modelAnswer}</Markdown></div>
          </details>
        </section>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="label">Brief · {total} marks · {a.timeMin} min</div>
            <NarrateButton text={a.brief} small />
          </div>
          <Markdown>{a.brief}</Markdown>
          <div className="mt-4 border-t border-line pt-3">
            <div className="label mb-2">Rubric</div>
            <ul className="space-y-1 text-sm text-mute">{a.rubric.map((r, i) => <li key={i} className="flex justify-between gap-3"><span>{r.criterion}</span><span className="num">{r.marks}</span></li>)}</ul>
          </div>
        </section>

        <section className="card flex flex-col p-5">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="label">Your answer</div>
            {left != null ? (
              <span className={`num text-sm ${left < 120 ? "text-red-hot" : "text-mute"}`}>{left > 0 ? `${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, "0")} left` : "Time's up: pens down"}</span>
            ) : (
              <button className="btn btn-ghost btn-sm" onClick={() => { setStarted(Date.now()); setNow(Date.now()); }}>Start the clock</button>
            )}
          </div>
          <textarea className="field min-h-72 flex-1 font-mono text-[14px] leading-relaxed" placeholder="Write it like you would in the exam. Show every step." value={text} onChange={(e) => setText(e.target.value)} />
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <label className="btn btn-ghost btn-sm cursor-pointer">
              <Camera className="h-4 w-4" /> Add photo of handwritten work
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={async (e) => {
                  const files = [...(e.target.files ?? [])].slice(0, 6 - photos.length);
                  const urls = await Promise.all(files.map(shrink));
                  setPhotos((p) => [...p, ...urls].slice(0, 6));
                  e.target.value = "";
                }}
              />
            </label>
            {photos.map((p, i) => (
              <span key={i} className="relative">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p} alt={`Page ${i + 1}`} className="h-12 w-12 rounded-md border border-line object-cover" />
                <button aria-label="Remove photo" className="absolute -right-1.5 -top-1.5 rounded-full bg-red p-0.5" onClick={() => setPhotos((x) => x.filter((_, k) => k !== i))}><X className="h-3 w-3" /></button>
              </span>
            ))}
          </div>
          {error && <div className="mt-3"><ErrorBox msg={error} /></div>}
          <button className="btn btn-red mt-4 py-3" onClick={() => void submit()} disabled={busy || !ai || (!text.trim() && !photos.length)}>
            {busy ? <Spinner label="The examiner is marking…" /> : g ? "Resubmit for grading" : "Submit for grading"}
          </button>
        </section>
      </div>
    </div>
  );
}

function List({ title, items, c }: { title: string; items: string[]; c: string }) {
  return (
    <div>
      <div className={`label mb-2 ${c}`}>{title}</div>
      <ul className="space-y-1.5 text-sm text-bone/90">{items.map((x, i) => <li key={i} className="flex gap-2"><span className={c}>▸</span>{x}</li>)}</ul>
    </div>
  );
}
