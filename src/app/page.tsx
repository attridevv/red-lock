"use client";
import Link from "next/link";
import { useMemo } from "react";
import { ArrowRight, Check, Flame, Radar, Sparkles, Target } from "lucide-react";
import { Onboarding } from "@/components/onboarding";
import { Markdown } from "@/components/markdown";
import { Bar, ErrorBox, NarrateButton, Spinner, Stat, masteryColor, useAIStatus } from "@/components/ui";
import { currentPhase, latestCutoff, localBriefing, ordersFor, pct, projection, rankFor, readiness, streak, totalXP, weakest } from "@/lib/engine";
import { useCtx, useMastery, useStreamText } from "@/lib/hooks";
import { daysBetween, setState, today, toggleDone, useHydrated, useMission, useStore } from "@/lib/store";

export default function WarRoom() {
  const hydrated = useHydrated();
  const m = useMission();
  if (!hydrated) return <div className="pt-10"><Spinner label="Loading…" /></div>;
  if (!m) return <Onboarding />;
  return <Dashboard />;
}

function Dashboard() {
  const s = useStore();
  const m = useMission()!;
  const mm = useMastery();
  const ctx = useCtx();
  const ai = useAIStatus();
  const d = m.dossier;
  const left = Math.max(0, daysBetween(today(), m.examDate));
  const { readiness: r, coverage } = readiness(m, mm);
  const proj = d ? projection(s, m, mm) : null;
  const cut = latestCutoff(m);
  const target = d?.targetMarks ?? null;
  const orders = ordersFor(s, m);
  const doneToday = s.done[today()] ?? [];
  const weak = weakest(m, mm, 5);
  const phase = currentPhase(m);
  const xp = totalXP(s);
  const rank = rankFor(xp);
  const st = streak(s);
  const qCount = s.attempts.filter((a) => a.missionId === m.id).reduce((t, a) => t + a.questions.length, 0);
  const mocks = s.attempts.filter((a) => a.missionId === m.id && a.kind === "mock").length;

  // Briefing: a free one built from your numbers; Claude's version only on request (cached for the day).
  const brief = s.briefing[m.id];
  const stream = useStreamText();
  const getBrief = useMemo(
    () => async () => {
      if (!ctx) return;
      const text = await stream.run("/api/coach", { ctx, mode: "briefing", messages: [] });
      if (text) setState((x) => ({ ...x, briefing: { ...x.briefing, [m.id]: { date: today(), text } } }));
    },
    [ctx, m.id, stream],
  );
  const aiBrief = brief?.date === today() ? brief.text : "";
  const briefText = stream.busy || stream.text ? stream.text : aiBrief || localBriefing(s, m);
  const isAI = Boolean(stream.busy || stream.text || aiBrief);

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="card-hot rise relative overflow-hidden p-5 sm:p-7">
        <div className="pointer-events-none absolute -right-6 -top-10 select-none text-[13rem] leading-none text-red/[.07] display">{left}</div>
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="min-w-0">
            <div className="label">{phase ? `Phase · ${phase.name}` : "Mission"}</div>
            <h1 className="display mt-2 text-4xl sm:text-6xl">{d?.examName ?? m.exam}</h1>
            <p className="mt-2 text-sm text-mute">
              {new Date(m.examDate + "T12:00:00").toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}
              {m.target && <> · target <span className="text-bone">{m.target}</span></>}
            </p>
          </div>
          <div className="flex items-end gap-2">
            <span className="display text-7xl leading-none text-red sm:text-8xl">{left}</span>
            <span className="label mb-2">days<br />left</span>
          </div>
        </div>

        {d && proj && (
          <div className="relative mt-6">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="label">Projected score vs the line</span>
              <span className="num text-mute">
                {proj.marks}/{proj.total} <span className="text-dim">({proj.basis})</span>
              </span>
            </div>
            <ScoreLine score={proj.marks} total={proj.total} cutoff={cut.marks} target={target} />
            <div className="mt-2 flex flex-wrap gap-x-5 gap-y-1 text-xs text-mute">
              {cut.marks != null && <span><i className="mr-1.5 inline-block h-2 w-2 bg-bone" />Last cutoff {cut.marks}</span>}
              {target != null && <span><i className="mr-1.5 inline-block h-2 w-2 bg-win" />Safe target {target}</span>}
              {cut.marks == null && cut.label && <span>Last cutoff: {cut.label}</span>}
            </div>
          </div>
        )}
      </section>

      {!d && (
        <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <div className="display text-2xl">Recon not done</div>
            <p className="text-sm text-mute">Red Lock needs the exam dossier (pattern, syllabus, cutoffs, weightage) before it can plan or drill you.</p>
          </div>
          <Link href="/recon?auto=1" className="btn btn-red"><Radar className="h-4 w-4" /> Run recon</Link>
        </div>
      )}
      {d && !m.phases && (
        <div className="card flex flex-wrap items-center justify-between gap-4 p-5">
          <div>
            <div className="display text-2xl">No campaign plan</div>
            <p className="text-sm text-mute">Build the phase-by-phase plan to exam day. Daily orders work without it, but they&apos;re sharper with it.</p>
          </div>
          <Link href="/plan?auto=1" className="btn btn-red">Build the plan <ArrowRight className="h-4 w-4" /></Link>
        </div>
      )}

      {/* Stats strip */}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Readiness" value={<>{d ? r : "—"}<span className="text-base text-mute">/100</span></>} sub={d ? `${coverage}% of syllabus tested` : "after recon"} hot />
        <Stat label="Streak" value={<span className="flex items-center gap-1.5">{st}<Flame className={`h-6 w-6 ${st ? "text-red" : "text-dim"}`} /></span>} sub={st ? "days unbroken" : "start today"} />
        <Stat label={`LV ${rank.level} · ${rank.title}`} value={xp} sub={`${rank.toNext} XP to next level`} />
        <Stat label="Questions faced" value={qCount} sub={`${mocks} mock${mocks === 1 ? "" : "s"} taken`} />
      </div>

      <div className="grid gap-6 lg:grid-cols-[1.25fr_1fr]">
        {/* Orders */}
        <section className="card p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <div className="label">Today&apos;s orders</div>
              <div className="display mt-1 text-2xl">{orders.filter((o) => doneToday.includes(o.key)).length}/{orders.length} done</div>
            </div>
            <Target className="h-6 w-6 text-red" />
          </div>
          <ul className="space-y-2">
            {orders.map((o) => {
              const done = doneToday.includes(o.key);
              return (
                <li key={o.key} className={`flex items-center gap-3 rounded-xl border p-3 transition ${done ? "border-line bg-ink/40 opacity-60" : "border-line bg-panel-2"}`}>
                  <button
                    aria-label={done ? "Mark not done" : "Mark done"}
                    onClick={() => toggleDone(o.key)}
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded-md border ${done ? "border-red bg-red" : "border-line-2"}`}
                  >
                    {done && <Check className="h-4 w-4 text-white" />}
                  </button>
                  <Link href={o.href} className="min-w-0 flex-1">
                    <div className={`text-[15px] font-medium ${done ? "line-through" : ""}`}>{o.label}</div>
                    <div className="truncate text-xs text-mute">{o.detail}</div>
                  </Link>
                  {o.xp > 0 && <span className="num text-xs text-dim">+{o.xp}</span>}
                </li>
              );
            })}
          </ul>
          {m.phases?.rules?.length ? (
            <div className="mt-5 border-t border-line pt-4">
              <div className="label mb-2">Non-negotiables</div>
              <ul className="space-y-1 text-sm text-mute">
                {m.phases.rules.map((r) => <li key={r} className="flex gap-2"><span className="text-red">▸</span>{r}</li>)}
              </ul>
            </div>
          ) : null}
        </section>

        <div className="space-y-6">
          {/* Briefing */}
          <section className="card p-5">
            <div className="mb-3 flex items-center justify-between gap-2">
              <div className="label">Coach briefing{isAI ? " · Claude" : " · free"}</div>
              <div className="flex gap-2">
                {briefText && <NarrateButton text={briefText} small />}
                {d && ai && !isAI && (
                  <button className="btn btn-ghost btn-sm" onClick={() => void getBrief()} disabled={stream.busy} title="Uses a little of your Claude credit">
                    <Sparkles className="h-3.5 w-3.5" /> Ask Claude
                  </button>
                )}
              </div>
            </div>
            {stream.error && <ErrorBox msg={stream.error} onRetry={() => void getBrief()} />}
            {stream.busy && !stream.text ? (
              <Spinner label="Coach is reading your numbers…" />
            ) : (
              <div className={stream.busy ? "caret" : ""}><Markdown>{briefText}</Markdown></div>
            )}
          </section>

          {/* Weak spots */}
          {d && (
            <section className="card p-5">
              <div className="mb-3 flex items-center justify-between">
                <div className="label">Attack list</div>
                <Link href="/stats" className="text-xs text-mute hover:text-bone">All topics →</Link>
              </div>
              <ul className="space-y-3">
                {weak.map((t) => (
                  <li key={t.id}>
                    <Link href={`/quiz?t=${t.id}`} className="group block">
                      <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                        <span className="truncate group-hover:text-red-hot">{t.name}</span>
                        <span className="num shrink-0 text-xs text-mute">{pct(mm[t.id]?.mastery)} · {t.weight}%</span>
                      </div>
                      <Bar value={mm[t.id]?.mastery ?? 0} color={masteryColor(mm[t.id]?.mastery)} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

function ScoreLine({ score, total, cutoff, target }: { score: number; total: number; cutoff: number | null; target: number | null }) {
  const p = (x: number) => `${Math.max(0, Math.min(100, (x / (total || 1)) * 100))}%`;
  const ahead = cutoff != null ? score >= cutoff : null;
  return (
    <div className="relative h-4 rounded-full bg-line">
      <div className={`absolute inset-y-0 left-0 rounded-full ${ahead === false ? "bg-red" : "bg-win"}`} style={{ width: p(score) }} />
      {cutoff != null && <div className="absolute -top-1 h-6 w-0.5 bg-bone" style={{ left: p(cutoff) }} title={`Cutoff ${cutoff}`} />}
      {target != null && <div className="absolute -top-1 h-6 w-0.5 bg-win" style={{ left: p(target) }} title={`Target ${target}`} />}
    </div>
  );
}
