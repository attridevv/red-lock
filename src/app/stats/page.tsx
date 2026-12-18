"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Download, Upload } from "lucide-react";
import { Bar, PageHead, Stat, masteryColor } from "@/components/ui";
import { latestCutoff, pct, projection, readiness, streak, totalXP } from "@/lib/engine";
import { useMastery } from "@/lib/hooks";
import { voices } from "@/lib/speech";
import { addDays, exportData, importData, resetAll, setState, today, useMission, useStore } from "@/lib/store";

export default function StatsPage() {
  const m = useMission();
  const s = useStore();
  const mm = useMastery();
  if (!m) return null;
  const d = m.dossier;
  const atts = s.attempts.filter((a) => a.missionId === m.id).sort((a, b) => a.at.localeCompare(b.at));
  const mocks = atts.filter((a) => a.kind === "mock");
  const total = d?.pattern.totalMarks ?? 100;
  const cut = latestCutoff(m);
  const { readiness: r, coverage } = d ? readiness(m, mm) : { readiness: 0, coverage: 0 };
  const proj = d ? projection(s, m, mm) : null;
  const allQ = atts.reduce((t, a) => t + a.questions.length, 0);
  const allC = atts.reduce((t, a) => t + a.correct, 0);
  const allW = atts.reduce((t, a) => t + a.wrong, 0);
  const allowance = d?.pattern.totalQuestions ? (d.pattern.durationMin * 60) / d.pattern.totalQuestions : null;
  const timed = atts.filter((a) => a.durationSec > 0);
  const avgT = timed.length ? timed.reduce((t, a) => t + a.timePerQ.reduce((x, y) => x + y, 0), 0) / Math.max(1, timed.reduce((t, a) => t + a.questions.length, 0)) : null;
  const negLost = atts.reduce((t, a) => t + a.wrong, 0) * Math.abs(d?.marking.wrong ?? 1);

  return (
    <div className="space-y-6">
      <PageHead kicker="Evaluator" title="The report card" sub="No opinions, just your numbers. This is what the exam sees." />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat hot label="Readiness" value={<>{r}<span className="text-base text-mute">/100</span></>} sub={`${coverage}% of syllabus tested`} />
        <Stat label="Projected" value={proj ? <>{proj.marks}<span className="text-base text-mute">/{proj.total}</span></> : "—"} sub={cut.marks != null ? `cutoff ${cut.marks} · target ${d?.targetMarks}` : proj?.basis} />
        <Stat label="Accuracy" value={allC + allW ? `${Math.round((allC / (allC + allW)) * 100)}%` : "—"} sub={`${allQ} questions faced`} />
        <Stat label="Lost to negatives" value={negLost ? `−${Math.round(negLost)}` : "0"} sub="marks thrown away on wrong answers" />
      </div>

      <section className="card p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="label">Mock trend · scaled to {total} marks</div>
          <div className="flex gap-4 text-xs text-mute">
            <span><i className="mr-1.5 inline-block h-0.5 w-4 bg-red align-middle" />you</span>
            {cut.marks != null && <span><i className="mr-1.5 inline-block h-0.5 w-4 bg-bone align-middle" />cutoff</span>}
            {d && <span><i className="mr-1.5 inline-block h-0.5 w-4 bg-win align-middle" />safe target</span>}
          </div>
        </div>
        {mocks.length < 2 ? (
          <p className="text-sm text-mute">{mocks.length ? "One mock down. The trend line appears after the second." : "No mocks yet."} <Link href="/mock" className="text-red-hot underline">Take a mock</Link></p>
        ) : (
          <LineChart
            points={mocks.map((a) => ({ label: new Date(a.at).toLocaleDateString(undefined, { day: "numeric", month: "short" }), v: Math.round((Math.max(0, a.score) / (a.max || 1)) * total) }))}
            max={total}
            lines={[...(cut.marks != null ? [{ v: cut.marks, c: "#f3f0ea" }] : []), ...(d ? [{ v: d.targetMarks, c: "#34d399" }] : [])]}
          />
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="card p-5">
          <div className="label mb-4">Speed</div>
          {avgT == null ? <p className="text-sm text-mute">Take a timed drill or a mock to see your pace.</p> : (
            <>
              <div className="num text-4xl font-semibold">{Math.round(avgT)}s <span className="text-base text-mute">per question</span></div>
              {allowance && (
                <p className={`mt-2 text-sm ${avgT > allowance ? "text-red-hot" : "text-win"}`}>
                  The paper allows {Math.round(allowance)}s. {avgT > allowance ? `You're ${Math.round(avgT - allowance)}s over. Speed is costing you questions.` : "You're inside the allowance. Use the spare time to re-check."}
                </p>
              )}
            </>
          )}
        </section>
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="label">Last 12 weeks</div>
            <span className="num text-xs text-mute">{streak(s)}-day streak · {totalXP(s)} XP</span>
          </div>
          <Heatmap activity={s.activity} />
        </section>
      </div>

      {d && (
        <section className="card p-5">
          <div className="label mb-4">Topic mastery · sorted by paper weight</div>
          <div className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2.5 text-sm sm:grid-cols-[1.4fr_1fr_60px_60px]">
            <span className="label text-dim">Topic</span>
            <span className="label hidden text-dim sm:block">Mastery</span>
            <span className="label hidden text-right text-dim sm:block">Seen</span>
            <span className="label text-right text-dim">Weight</span>
            {[...d.topics].sort((a, b) => b.weight - a.weight).map((t) => (
              <Row key={t.id} id={t.id} name={t.name} subject={t.subject} weight={t.weight} mastery={mm[t.id]?.mastery ?? null} seen={mm[t.id]?.seen ?? 0} />
            ))}
          </div>
        </section>
      )}

      <SpendCard />

      <Settings />
    </div>
  );
}

function Row({ id, name, subject, weight, mastery, seen }: { id: string; name: string; subject: string; weight: number; mastery: number | null; seen: number }) {
  return (
    <>
      <Link href={`/quiz?t=${id}`} className="min-w-0 truncate hover:text-red-hot">{name} <span className="text-xs text-dim">· {subject}</span></Link>
      <div className="hidden items-center gap-2 sm:flex"><div className="flex-1"><Bar value={mastery ?? 0} color={masteryColor(mastery)} /></div><span className="num w-10 text-right text-xs text-mute">{pct(mastery)}</span></div>
      <span className="num hidden text-right text-mute sm:block">{seen}</span>
      <span className="num text-right text-mute">{weight}%</span>
    </>
  );
}

function LineChart({ points, max, lines }: { points: { label: string; v: number }[]; max: number; lines: { v: number; c: string }[] }) {
  const W = 640, H = 220, P = { l: 36, r: 12, t: 12, b: 26 };
  const x = (i: number) => P.l + (i / Math.max(1, points.length - 1)) * (W - P.l - P.r);
  const y = (v: number) => P.t + (1 - Math.max(0, Math.min(max, v)) / (max || 1)) * (H - P.t - P.b);
  const path = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.v)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Mock score trend">
      {[0, 0.25, 0.5, 0.75, 1].map((f) => (
        <g key={f}>
          <line x1={P.l} x2={W - P.r} y1={y(max * f)} y2={y(max * f)} stroke="#27272b" />
          <text x={P.l - 6} y={y(max * f) + 4} textAnchor="end" fontSize="10" fill="#5f5d59" fontFamily="var(--font-jet)">{Math.round(max * f)}</text>
        </g>
      ))}
      {lines.map((l) => <line key={l.c} x1={P.l} x2={W - P.r} y1={y(l.v)} y2={y(l.v)} stroke={l.c} strokeDasharray="5 4" strokeWidth="1.2" opacity=".8" />)}
      <path d={`${path} L${x(points.length - 1)},${y(0)} L${x(0)},${y(0)} Z`} fill="url(#rl-g)" />
      <defs><linearGradient id="rl-g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#e3172e" stopOpacity=".28" /><stop offset="1" stopColor="#e3172e" stopOpacity="0" /></linearGradient></defs>
      <path d={path} fill="none" stroke="#e3172e" strokeWidth="2.5" strokeLinejoin="round" />
      {points.map((p, i) => (
        <g key={i}>
          <circle cx={x(i)} cy={y(p.v)} r="4" fill="#09090a" stroke="#e3172e" strokeWidth="2"><title>{`${p.label}: ${p.v}`}</title></circle>
          {(points.length <= 8 || i % Math.ceil(points.length / 8) === 0) && <text x={x(i)} y={H - 6} textAnchor="middle" fontSize="10" fill="#8f8c86" fontFamily="var(--font-jet)">{p.label}</text>}
        </g>
      ))}
    </svg>
  );
}

function Heatmap({ activity }: { activity: Record<string, number> }) {
  const end = today();
  const start = addDays(end, -83 - new Date(end + "T12:00:00").getDay());
  const days = Array.from({ length: 84 + new Date(end + "T12:00:00").getDay() + 1 }, (_, i) => addDays(start, i)).filter((d) => d <= end);
  const max = Math.max(1, ...days.map((d) => activity[d] ?? 0));
  const cols: string[][] = [];
  days.forEach((d, i) => (cols[Math.floor(i / 7)] ??= []).push(d));
  return (
    <div className="flex gap-[3px] overflow-x-auto">
      {cols.map((c, i) => (
        <div key={i} className="flex flex-col gap-[3px]">
          {c.map((d) => {
            const v = activity[d] ?? 0;
            return <div key={d} title={`${d}: ${v} XP`} className="h-3.5 w-3.5 rounded-[3px]" style={{ background: v ? `rgb(227 23 46 / ${0.25 + 0.75 * (v / max)})` : "#1d1d21" }} />;
          })}
        </div>
      ))}
    </div>
  );
}

function SpendCard() {
  const s = useStore();
  const u = s.usage;
  const t = today();
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, -i)).reduce((sum, d) => sum + (u?.byDay?.[d] ?? 0), 0);
  const money = (x: number) => (x < 0.01 && x > 0 ? "<$0.01" : `$${x.toFixed(2)}`);
  return (
    <section className="card p-5">
      <div className="label mb-4">Claude spend · estimated from your usage</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <div><div className="num text-2xl font-semibold">{money(u?.byDay?.[t] ?? 0)}</div><div className="text-xs text-mute">today</div></div>
        <div><div className="num text-2xl font-semibold">{money(week)}</div><div className="text-xs text-mute">last 7 days</div></div>
        <div><div className="num text-2xl font-semibold">{money(u?.usd ?? 0)}</div><div className="text-xs text-mute">all time · {u?.calls ?? 0} calls</div></div>
        <div><div className="num text-2xl font-semibold">{(((u?.inTok ?? 0) + (u?.outTok ?? 0)) / 1000).toFixed(0)}k</div><div className="text-xs text-mute">tokens · {u?.searches ?? 0} web searches</div></div>
      </div>
      <p className="mt-4 text-xs text-mute">
        Free, no credit: the War Room briefing, the debrief after a test, the free primer on each topic, the mistakes bank, re-sitting old mocks, flashcard reviews and saved lessons.
        Costs credit: recon, new lessons, new questions and papers, new flashcards, assignments and grading, and coach chat. Your Anthropic Console billing page has the exact figures.
      </p>
    </section>
  );
}

function Settings() {
  const s = useStore();
  const [vs, setVs] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    const load = () => setVs(voices());
    load();
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.onvoiceschanged = load;
  }, []);
  const set = (k: "narrate" | "rate" | "voice", v: boolean | number | string) => setState((x) => ({ ...x, settings: { ...x.settings, [k]: v } }));

  return (
    <section className="card p-5">
      <div className="label mb-4">Settings</div>
      <div className="grid gap-5 md:grid-cols-3">
        <div>
          <div className="mb-2 text-sm">Narration voice</div>
          <select className="field text-sm" value={s.settings.voice} onChange={(e) => set("voice", e.target.value)} aria-label="Narration voice">
            <option value="">Auto (Indian / British English)</option>
            {vs.map((v) => <option key={v.name} value={v.name}>{v.name} · {v.lang}</option>)}
          </select>
          <label className="mt-3 flex items-center gap-2 text-sm text-mute">
            <input type="checkbox" checked={s.settings.narrate} onChange={(e) => set("narrate", e.target.checked)} className="accent-[#e3172e]" /> Coach speaks replies out loud
          </label>
        </div>
        <div>
          <div className="mb-2 text-sm">Speed <span className="num text-mute">{s.settings.rate.toFixed(2)}×</span></div>
          <input type="range" min={0.7} max={1.6} step={0.05} value={s.settings.rate} onChange={(e) => set("rate", Number(e.target.value))} className="w-full accent-[#e3172e]" aria-label="Narration speed" />
        </div>
        <div>
          <div className="mb-2 text-sm">Your data lives in this browser</div>
          <div className="flex flex-wrap gap-2">
            <button
              className="btn btn-ghost btn-sm"
              onClick={() => {
                const blob = new Blob([exportData()], { type: "application/json" });
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = `red-lock-backup-${today()}.json`;
                a.click();
                URL.revokeObjectURL(a.href);
              }}
            >
              <Download className="h-4 w-4" /> Back up
            </button>
            <label className="btn btn-ghost btn-sm cursor-pointer">
              <Upload className="h-4 w-4" /> Restore
              <input type="file" accept="application/json" className="hidden" onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                try {
                  importData(await f.text());
                  alert("Restored.");
                } catch (err) {
                  alert(err instanceof Error ? err.message : "Couldn't read that file.");
                }
              }} />
            </label>
            <button className="btn btn-ghost btn-sm text-mute" onClick={() => confirm("Erase ALL missions and progress in this browser?") && resetAll()}>Erase all</button>
          </div>
        </div>
      </div>
    </section>
  );
}
