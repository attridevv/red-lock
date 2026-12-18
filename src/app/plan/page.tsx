"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { Map as MapIcon } from "lucide-react";
import { ErrorBox, PageHead, Spinner, useAIStatus } from "@/components/ui";
import { postJSON } from "@/lib/api";
import { currentPhase, ordersFor, topicName } from "@/lib/engine";
import { useCtx } from "@/lib/hooks";
import type { Phases } from "@/lib/schemas";
import { addDays, daysBetween, setState, today, useMission, useStore } from "@/lib/store";

export default function PlanPage() {
  return (
    <Suspense>
      <Plan />
    </Suspense>
  );
}

function Plan() {
  const m = useMission();
  const s = useStore();
  const ctx = useCtx();
  const ai = useAIStatus();
  const router = useRouter();
  const params = useSearchParams();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const started = useRef(false);

  async function build() {
    if (!m?.dossier || !ctx) return;
    setBusy(true);
    setError(null);
    try {
      const phases = await postJSON<Phases>("/api/plan", {
        ctx,
        topics: m.dossier.topics.map((t) => ({ id: t.id, name: t.name, subject: t.subject, weight: t.weight, yield: t.yield })),
      });
      setState((x) => ({ ...x, missions: x.missions.map((mm) => (mm.id === m.id ? { ...mm, phases } : mm)) }));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    if (params.get("auto") && m?.dossier && !m.phases && ai && !started.current) {
      started.current = true;
      router.replace("/plan");
      void build();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, m, ai]);

  if (!m) return null;
  if (!m.dossier)
    return (
      <>
        <PageHead kicker="Campaign" title="The plan" />
        <div className="card p-6 text-sm text-mute">Run <Link className="text-red-hot underline" href="/recon?auto=1">recon</Link> first; the plan is built from the dossier.</div>
      </>
    );

  const ph = m.phases?.phases ?? [];
  const start = ph[0]?.start ?? today();
  const span = Math.max(1, daysBetween(start, m.examDate));
  const nowPos = Math.max(0, Math.min(100, (daysBetween(start, today()) / span) * 100));
  const cur = currentPhase(m);
  const upcoming = Array.from({ length: 7 }, (_, i) => addDays(today(), i)).filter((d) => d < m.examDate);

  return (
    <div>
      <PageHead
        kicker="Campaign"
        title="The plan"
        sub={`${daysBetween(today(), m.examDate)} days to ${m.dossier.examName}. Phases are set by Red Lock; daily orders adapt to your mastery as you go.`}
        right={<button className="btn btn-red btn-sm" onClick={() => void build()} disabled={busy || !ai}><MapIcon className="h-4 w-4" />{m.phases ? "Rebuild plan" : "Build plan"}</button>}
      />
      {error && <div className="mb-6"><ErrorBox msg={error} onRetry={() => void build()} /></div>}
      {busy && <div className="card mb-6 p-5"><Spinner label="Drawing up the campaign to exam day…" /></div>}

      {ph.length > 0 && (
        <>
          <section className="card mb-6 p-5">
            <div className="label mb-4">Timeline</div>
            <div className="relative flex h-12 overflow-hidden rounded-lg">
              {ph.map((p, i) => {
                const w = (Math.max(1, daysBetween(p.start, p.end) + 1) / (span || 1)) * 100;
                const active = cur?.name === p.name;
                return (
                  <div key={p.name + i} style={{ width: `${w}%` }} className={`flex min-w-0 items-center border-r border-ink px-2 text-[11px] font-semibold uppercase tracking-wider ${active ? "bg-red text-white" : i % 2 ? "bg-panel-2 text-mute" : "bg-line text-mute"}`}>
                    <span className="truncate">{p.name}</span>
                  </div>
                );
              })}
              <div className="absolute inset-y-0 w-0.5 bg-bone" style={{ left: `${nowPos}%` }} title="Today" />
            </div>
            <div className="num mt-2 flex justify-between text-xs text-mute"><span>{start}</span><span>exam {m.examDate}</span></div>
          </section>

          <div className="grid gap-4 md:grid-cols-2">
            {ph.map((p, i) => (
              <section key={p.name + i} className={`${cur?.name === p.name ? "card-hot" : "card"} p-5`}>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="label">Phase {i + 1} · {p.mocksPerWeek} mock{p.mocksPerWeek === 1 ? "" : "s"}/week</div>
                    <div className="display mt-1 text-2xl">{p.name}</div>
                  </div>
                  <span className="num text-xs text-mute">{p.start} → {p.end}</span>
                </div>
                <p className="mt-2 text-sm text-bone/90">{p.goal}</p>
                <div className="mt-3 flex flex-wrap gap-1">
                  {p.topicIds.map((id) => <Link href={`/learn?t=${id}`} key={id} className="chip text-[11.5px] hover:border-red">{topicName(m, id)}</Link>)}
                </div>
              </section>
            ))}
          </div>
        </>
      )}

      <section className="card mt-6 p-5">
        <div className="label mb-4">Next 7 days of orders</div>
        <div className="space-y-4">
          {upcoming.map((d) => (
            <div key={d} className="grid gap-2 sm:grid-cols-[120px_1fr]">
              <div className="num text-sm text-mute">{d === today() ? <span className="text-red">Today</span> : new Date(d + "T12:00:00").toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" })}</div>
              <div className="flex flex-wrap gap-1.5">
                {ordersFor(s, m, d).map((o) => (
                  <Link key={o.key} href={o.href} className={`chip ${o.kind === "mock" ? "border-red text-red-hot" : ""}`}>{o.label}</Link>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
