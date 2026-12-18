"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { ArrowRight, ExternalLink, Plus, Radar, Search, Trash2 } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { Bar, ErrorBox, NarrateButton, PageHead, masteryColor, useAIStatus } from "@/components/ui";
import { streamNDJSON } from "@/lib/api";
import { pct } from "@/lib/engine";
import { useMastery } from "@/lib/hooks";
import type { Dossier } from "@/lib/schemas";
import { setState, today, useMission, useStore } from "@/lib/store";

export default function ReconPage() {
  return (
    <Suspense>
      <Recon />
    </Suspense>
  );
}

function Recon() {
  const m = useMission();
  const s = useStore();
  const ai = useAIStatus();
  const router = useRouter();
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState("");
  const [log, setLog] = useState<string[]>([]);
  const [sources, setSources] = useState<{ title: string; url: string }[]>([]);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  async function run() {
    if (!m) return;
    setBusy(true);
    setError(null);
    setLog([]);
    setSources([]);
    setNotes("");
    setPhase("Starting");
    try {
      await streamNDJSON(
        "/api/recon",
        { exam: m.exam, course: m.course, examDate: m.examDate, target: m.target, level: m.level, notes: m.notes, today: today() },
        (ev) => {
          if (ev.t === "phase") setPhase(ev.v);
          else if (ev.t === "status") setLog((l) => [...l.slice(-60), ev.v]);
          else if (ev.t === "source") setSources((p) => (p.some((x) => x.url === ev.url) ? p : [...p, { title: ev.title, url: ev.url }]));
          else if (ev.t === "text") setNotes((n) => n + ev.v);
          else if (ev.t === "dossier") {
            const dossier = ev.v as Dossier;
            setState((x) => ({ ...x, missions: x.missions.map((mm) => (mm.id === m.id ? { ...mm, dossier, phases: mm.phases } : mm)) }));
          }
        },
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
      setPhase("");
    }
  }

  useEffect(() => {
    if (params.get("auto") && m && !m.dossier && ai && !started.current) {
      started.current = true;
      router.replace("/recon");
      void run();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, m, ai]);

  if (!m) return null;
  const d = m.dossier;

  return (
    <div>
      <PageHead
        kicker="Recon · intelligence"
        title={d ? "The dossier" : "Recon"}
        sub={d ? `Researched ${new Date(d.researchedAt).toLocaleDateString()} from ${d.sources.length} sources. ${d.confidence}` : "Red Lock searches the web for the official notification, syllabus, past papers, cutoffs and topper analyses, then compiles them into one dossier."}
        right={
          <>
            {s.missions.length > 1 && (
              <select
                className="field w-auto py-2 text-sm"
                value={m.id}
                onChange={(e) => setState((x) => ({ ...x, missionId: e.target.value }))}
                aria-label="Switch mission"
              >
                {s.missions.map((x) => <option key={x.id} value={x.id}>{x.dossier?.examName ?? x.exam}</option>)}
              </select>
            )}
            <button className="btn btn-ghost btn-sm" onClick={() => { setState((x) => ({ ...x, missionId: null })); router.push("/"); }}>
              <Plus className="h-4 w-4" /> New mission
            </button>
            {!busy && (
              <button className="btn btn-red btn-sm" onClick={() => void run()} disabled={!ai}>
                <Radar className="h-4 w-4" /> {d ? "Re-run recon" : "Run recon"}
              </button>
            )}
          </>
        }
      />

      {error && <div className="mb-6"><ErrorBox msg={error} onRetry={() => void run()} /></div>}

      {busy && (
        <section className="card-hot mb-8 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="display text-2xl">{phase || "Working"}<span className="pulse text-red">…</span></div>
            <span className="num text-sm text-mute">{sources.length} sources found · {log.length} moves</span>
          </div>
          <p className="mt-1 text-sm text-mute">This takes a few minutes. Every paper worth reading gets read. Keep this tab open.</p>
          <div className="mt-4 grid gap-4 lg:grid-cols-2">
            <div className="scroll-thin max-h-72 overflow-y-auto rounded-xl border border-line bg-ink/60 p-3 font-mono text-[12.5px] leading-relaxed">
              {log.length === 0 && <span className="text-dim">waiting for the first search…</span>}
              {log.map((l, i) => (
                <div key={i} className={`flex gap-2 ${i === log.length - 1 ? "text-bone" : "text-mute"}`}>
                  <Search className="mt-1 h-3 w-3 shrink-0 text-red" />
                  <span className="break-all">{l}</span>
                </div>
              ))}
            </div>
            <div className="scroll-thin max-h-72 overflow-y-auto rounded-xl border border-line bg-ink/60 p-3 text-sm">
              <div className="label mb-2">Field notes (live)</div>
              {notes ? <Markdown className="text-[13.5px]">{notes.slice(-4000)}</Markdown> : <span className="text-dim">notes appear as findings come in…</span>}
            </div>
          </div>
        </section>
      )}

      {!d && !busy && (
        <div className="card p-6 text-sm text-mute">
          {ai === false ? "Claude isn't connected, so recon can't run yet." : <>Hit <b className="text-bone">Run recon</b> to begin. Exam: <b className="text-bone">{m.exam}</b>, date {m.examDate}.</>}
        </div>
      )}

      {d && <DossierView d={d} hasPlan={Boolean(m.phases)} />}

      {d && (
        <div className="mt-10 border-t border-line pt-6">
          <button
            className="btn btn-ghost btn-sm text-mute"
            onClick={() => {
              if (!confirm(`Delete the mission "${d.examName}" and all its progress? This can't be undone.`)) return;
              setState((x) => ({
                ...x,
                missions: x.missions.filter((mm) => mm.id !== m.id),
                attempts: x.attempts.filter((a) => a.missionId !== m.id),
                cards: x.cards.filter((c) => c.missionId !== m.id),
                assignments: x.assignments.filter((a) => a.missionId !== m.id),
                missionId: x.missions.find((mm) => mm.id !== m.id)?.id ?? null,
              }));
              router.push("/");
            }}
          >
            <Trash2 className="h-4 w-4" /> Delete this mission
          </button>
        </div>
      )}
    </div>
  );
}

function DossierView({ d, hasPlan }: { d: Dossier; hasPlan: boolean }) {
  const mm = useMastery();
  const subjects = [...new Set(d.topics.map((t) => t.subject))];
  const narration = `${d.examName}. ${d.summary} The paper: ${d.pattern.totalQuestions} questions, ${d.pattern.totalMarks} marks, ${d.pattern.durationMin} minutes. Marking: plus ${d.marking.correct} for correct, ${d.marking.wrong} for wrong. Your safe target is ${d.targetMarks}. Strategy: ${d.strategy.join(". ")}. Traps: ${d.traps.join(". ")}.`;

  return (
    <div className="space-y-6">
      <section className="card p-5 sm:p-6">
        <div className="flex flex-col-reverse items-start justify-between gap-4 sm:flex-row">
          <div className="min-w-0 flex-1">
            <div className="label">{d.conductingBody}</div>
            <h2 className="display mt-1 text-3xl">{d.examName}</h2>
            <p className="mt-3 max-w-3xl text-[15px] leading-relaxed text-bone/90">{d.summary}</p>
          </div>
          <div className="flex shrink-0 gap-2">
            <NarrateButton text={narration} small />
            {!hasPlan && <Link href="/plan?auto=1" className="btn btn-red btn-sm">Build plan <ArrowRight className="h-4 w-4" /></Link>}
          </div>
        </div>
        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Fact k="Questions" v={d.pattern.totalQuestions} />
          <Fact k="Marks" v={d.pattern.totalMarks} />
          <Fact k="Duration" v={`${d.pattern.durationMin}m`} />
          <Fact k="Safe target" v={d.targetMarks} hot />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <div className="label mb-3">Pattern · {d.pattern.mode}</div>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-mute"><th className="pb-2 font-normal">Section</th><th className="pb-2 text-right font-normal">Qs</th><th className="pb-2 text-right font-normal">Marks</th></tr></thead>
            <tbody>
              {d.pattern.sections.map((x) => (
                <tr key={x.name} className="border-t border-line">
                  <td className="py-2 pr-2">{x.name}{x.note && <div className="text-xs text-mute">{x.note}</div>}</td>
                  <td className="num py-2 text-right">{x.questions}</td>
                  <td className="num py-2 text-right">{x.marks}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="mt-4 flex flex-wrap gap-1.5">{d.pattern.questionTypes.map((q) => <span key={q} className="chip">{q}</span>)}</div>
          <div className="mt-4 rounded-lg border border-line bg-ink/50 p-3 text-sm">
            <span className="num text-win">+{d.marking.correct}</span> correct · <span className="num text-red-hot">{d.marking.wrong}</span> wrong · <span className="num">{d.marking.unattempted}</span> skipped
            {d.marking.note && <div className="mt-1 text-xs text-mute">{d.marking.note}</div>}
          </div>
        </section>

        <section className="card p-5">
          <div className="label mb-3">Cutoffs: the line you cross</div>
          {d.cutoffs.length ? (
            <table className="w-full text-sm">
              <tbody>
                {d.cutoffs.map((c, i) => (
                  <tr key={i} className="border-t border-line first:border-0">
                    <td className="num py-2 pr-3 text-mute">{c.year}</td>
                    <td className="py-2 pr-3">{c.category}</td>
                    <td className="num py-2 text-right font-semibold">{c.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-sm text-mute">No published cutoffs found.</p>}
        </section>
      </div>

      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="label">Syllabus map · {d.topics.length} topics · weight × yield</div>
          <div className="flex gap-3 text-xs text-mute"><span><i className="mr-1 inline-block h-2 w-2 rounded-full bg-red" />high yield</span><span>mastery bar under each</span></div>
        </div>
        <div className="space-y-6">
          {subjects.map((sub) => (
            <div key={sub}>
              <div className="display mb-2 text-xl text-bone/90">{sub}</div>
              <div className="grid gap-2 md:grid-cols-2">
                {d.topics.filter((t) => t.subject === sub).sort((a, b) => b.weight - a.weight).map((t) => (
                  <details key={t.id} className="group rounded-xl border border-line bg-panel-2 p-3">
                    <summary className="flex cursor-pointer list-none items-center gap-3">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${t.yield === "high" ? "bg-red" : t.yield === "medium" ? "bg-warn" : "bg-dim"}`} />
                      <span className="min-w-0 flex-1 truncate text-[14.5px]">{t.name}</span>
                      <span className="num text-xs text-mute">{t.weight}%</span>
                    </summary>
                    <div className="mt-2"><Bar value={mm[t.id]?.mastery ?? 0} color={masteryColor(mm[t.id]?.mastery)} /></div>
                    <div className="mt-3 space-y-2 text-sm">
                      <p className="text-mute"><span className="text-bone">How it&apos;s asked:</span> {t.pyqNote}</p>
                      <div className="flex flex-wrap gap-1">{t.subtopics.map((x) => <span key={x} className="chip text-[11.5px]">{x}</span>)}</div>
                      <div className="flex gap-2 pt-1">
                        <Link className="btn btn-ghost btn-sm" href={`/learn?t=${t.id}`}>Learn</Link>
                        <Link className="btn btn-ghost btn-sm" href={`/quiz?t=${t.id}`}>Drill</Link>
                        <span className="num ml-auto self-center text-xs text-mute">mastery {pct(mm[t.id]?.mastery)}</span>
                      </div>
                    </div>
                  </details>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <ListCard title="How toppers play it" items={d.strategy} />
        <ListCard title="Traps that cost marks" items={d.traps} hot />
      </div>

      <section className="card p-5">
        <div className="label mb-3">Arsenal: books, PYQ sets, resources</div>
        <div className="grid gap-2 md:grid-cols-2">
          {d.resources.map((r) => (
            <div key={r.title} className="rounded-xl border border-line bg-panel-2 p-3 text-sm">
              <div className="font-medium">{r.title} <span className="chip ml-1 text-[11px]">{r.kind}</span></div>
              <div className="mt-1 text-mute">{r.why}</div>
            </div>
          ))}
        </div>
      </section>

      <section className="card p-5">
        <div className="label mb-3">Sources</div>
        <ul className="grid gap-1.5 text-sm md:grid-cols-2">
          {d.sources.map((x) => (
            <li key={x.url} className="truncate">
              <a href={x.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-mute hover:text-bone">
                <ExternalLink className="h-3 w-3 shrink-0 text-red" />{x.title || x.url}
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Fact({ k, v, hot }: { k: string; v: React.ReactNode; hot?: boolean }) {
  return (
    <div className={`rounded-xl border p-3 ${hot ? "border-red/50 bg-red/10" : "border-line bg-ink/40"}`}>
      <div className="label">{k}</div>
      <div className="num mt-1 text-2xl font-semibold">{v}</div>
    </div>
  );
}

function ListCard({ title, items, hot }: { title: string; items: string[]; hot?: boolean }) {
  return (
    <section className={`${hot ? "card-hot" : "card"} p-5`}>
      <div className="label mb-3">{title}</div>
      <ul className="space-y-2 text-[14.5px]">
        {items.map((x, i) => (
          <li key={i} className="flex gap-3">
            <span className="num shrink-0 text-red">{String(i + 1).padStart(2, "0")}</span>
            <span className="text-bone/90">{x}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
