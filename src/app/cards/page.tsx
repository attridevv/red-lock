"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { Layers, Plus, RotateCw, Trash2 } from "lucide-react";
import { Inline, Markdown } from "@/components/markdown";
import { ErrorBox, NarrateButton, PageHead, Spinner, useAIStatus } from "@/components/ui";
import { postJSON } from "@/lib/api";
import { reviewCard, topicName, weakest } from "@/lib/engine";
import { useCtx, useMastery } from "@/lib/hooks";
import { addXP, markDone, setState, today, uid, useMission, useStore, type Card } from "@/lib/store";

export default function CardsPage() {
  return (
    <Suspense>
      <Cards />
    </Suspense>
  );
}

function Cards() {
  const m = useMission();
  const s = useStore();
  const mm = useMastery();
  const ctx = useCtx();
  const ai = useAIStatus();
  const params = useSearchParams();
  const [topic, setTopic] = useState<string>(params.get("t") ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const deck = useMemo(() => (m ? s.cards.filter((c) => c.missionId === m.id) : []), [s.cards, m]);
  const due = deck.filter((c) => c.due <= today());

  if (!m) return null;
  if (!m.dossier)
    return (
      <>
        <PageHead kicker="Recall" title="Flashcards" />
        <div className="card p-6 text-sm text-mute">Run <Link className="text-red-hot underline" href="/recon?auto=1">recon</Link> first.</div>
      </>
    );
  const topics = m.dossier.topics;

  async function forge() {
    if (!ctx || !m?.dossier) return;
    const sel = topic ? topics.filter((t) => t.id === topic) : weakest(m, mm, 3);
    setBusy(true);
    setError(null);
    try {
      const r = await postJSON<{ cards: { topicId: string; front: string; back: string }[] }>("/api/cards", {
        ctx,
        topics: sel.map((t) => ({ id: t.id, subject: t.subject, name: t.name, subtopics: t.subtopics })),
        count: sel.length === 1 ? 12 : 15,
        existing: deck.filter((c) => sel.some((t) => t.id === c.topicId)).map((c) => c.front.slice(0, 80)),
      });
      const ids = new Set(sel.map((t) => t.id));
      const fresh: Card[] = r.cards.filter((c) => c.front && c.back).map((c) => ({
        id: uid(), missionId: m.id, topicId: ids.has(c.topicId) ? c.topicId : sel[0].id, front: c.front, back: c.back, box: 0, due: today(), reps: 0, lapses: 0,
      }));
      setState((x) => ({ ...x, cards: [...x.cards, ...fresh] }));
      markDone(`${today()}:cards`);
      addXP(10);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (reviewing) return <Review queue={due} onExit={() => setReviewing(false)} />;

  const boxes = [0, 1, 2, 3, 4, 5].map((b) => deck.filter((c) => Math.min(5, c.box) === b).length);
  const byTopic = topics.map((t) => ({ t, n: deck.filter((c) => c.topicId === t.id).length })).filter((x) => x.n);

  return (
    <div>
      <PageHead kicker="Recall" title="Flashcards" sub="Spaced repetition: a card you know comes back in weeks, a card you miss comes back today. Ten minutes a day keeps the whole syllabus warm." />
      {error && <div className="mb-5"><ErrorBox msg={error} onRetry={() => void forge()} /></div>}
      <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
        <section className="card-hot flex flex-col justify-between p-6">
          <div>
            <div className="label">Due today</div>
            <div className="display mt-2 text-7xl">{due.length}</div>
            <p className="mt-1 text-sm text-mute">{deck.length} cards in the deck</p>
          </div>
          <button className="btn btn-red mt-6 py-3" disabled={!due.length} onClick={() => setReviewing(true)}>
            <RotateCw className="h-4 w-4" /> {due.length ? "Start review" : "All clear for today"}
          </button>
        </section>
        <section className="card p-6">
          <div className="label mb-2">Forge new cards</div>
          <select className="field" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic for new cards">
            <option value="">My 3 weakest topics</option>
            {topics.map((t) => <option key={t.id} value={t.id}>{t.subject} · {t.name}</option>)}
          </select>
          <button className="btn btn-ghost mt-3 w-full" onClick={() => void forge()} disabled={busy || !ai}>
            {busy ? <Spinner label="Forging…" /> : <><Plus className="h-4 w-4" /> Generate cards</>}
          </button>
          <div className="mt-6">
            <div className="label mb-2">Memory strength (box 0 → 5)</div>
            <div className="flex h-20 items-end gap-1.5">
              {boxes.map((n, i) => (
                <div key={i} className="flex flex-1 flex-col items-center gap-1">
                  <div className="w-full rounded-t" style={{ height: `${deck.length ? Math.max(4, (n / deck.length) * 64) : 4}px`, background: i < 2 ? "#e3172e" : i < 4 ? "#f5b301" : "#34d399", opacity: n ? 1 : 0.25 }} />
                  <span className="num text-[10px] text-mute">{n}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {byTopic.length > 0 && (
        <section className="card mt-6 p-5">
          <div className="label mb-3">Deck</div>
          <div className="space-y-2">
            {byTopic.map(({ t, n }) => (
              <details key={t.id} className="rounded-xl border border-line bg-panel-2 p-3">
                <summary className="flex cursor-pointer list-none items-center gap-2 text-sm">
                  <Layers className="h-4 w-4 text-red" />
                  <span className="flex-1">{t.name}</span>
                  <span className="num text-xs text-mute">{n}</span>
                </summary>
                <ul className="mt-3 space-y-2">
                  {deck.filter((c) => c.topicId === t.id).map((c) => (
                    <li key={c.id} className="flex items-start gap-3 border-t border-line pt-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <Inline>{c.front}</Inline>
                        <div className="mt-1 text-mute"><Inline>{c.back}</Inline></div>
                      </div>
                      <span className="num shrink-0 text-[11px] text-dim">box {c.box} · {c.due}</span>
                      <button aria-label="Delete card" className="shrink-0 text-dim hover:text-red" onClick={() => setState((x) => ({ ...x, cards: x.cards.filter((y) => y.id !== c.id) }))}><Trash2 className="h-4 w-4" /></button>
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

function Review({ queue, onExit }: { queue: Card[]; onExit: () => void }) {
  const m = useMission();
  const [order] = useState(() => [...queue].sort(() => Math.random() - 0.5).map((c) => c.id));
  const [i, setI] = useState(0);
  const [again, setAgain] = useState<string[]>([]);
  const [flip, setFlip] = useState(false);
  const [stats, setStats] = useState({ good: 0, again: 0 });
  const s = useStore();
  const list = [...order, ...again];
  const card = s.cards.find((c) => c.id === list[i]);

  function grade(g: "again" | "hard" | "good" | "easy") {
    if (!card) return;
    setState((x) => ({ ...x, cards: x.cards.map((c) => (c.id === card.id ? reviewCard(c, g) : c)) }));
    if (g === "again") setAgain((a) => [...a, card.id]);
    setStats((st) => (g === "again" ? { ...st, again: st.again + 1 } : { ...st, good: st.good + 1 }));
    addXP(2);
    setFlip(false);
    setI((n) => n + 1);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === " ") {
        e.preventDefault();
        setFlip((f) => !f);
      } else if (flip && ["1", "2", "3", "4"].includes(e.key)) grade((["again", "hard", "good", "easy"] as const)[Number(e.key) - 1]);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  useEffect(() => {
    if (!card && i > 0) markDone(`${today()}:cards`);
  }, [card, i]);

  if (!card)
    return (
      <div className="mx-auto mt-10 max-w-md text-center">
        <div className="display text-5xl">Deck cleared.</div>
        <p className="num mt-3 text-mute">{stats.good} recalled · {stats.again} missed</p>
        <button className="btn btn-red mt-6" onClick={onExit}>Done</button>
      </div>
    );

  return (
    <div className="mx-auto max-w-2xl">
      <div className="mb-4 flex items-center justify-between">
        <button className="btn btn-ghost btn-sm" onClick={onExit}>Exit</button>
        <span className="num text-sm text-mute">{i + 1} / {list.length}</span>
      </div>
      <div className="bar mb-6"><i style={{ width: `${(i / list.length) * 100}%` }} /></div>
      <button onClick={() => setFlip((f) => !f)} className={`${flip ? "card" : "card-hot"} block min-h-72 w-full p-8 text-left transition`}>
        <div className="label mb-4">{topicName(m, card.topicId)} · {flip ? "answer" : "question"}</div>
        <div className="text-xl"><Markdown>{card.front}</Markdown></div>
        {flip && <div className="rise mt-6 border-t border-line pt-6 text-lg"><Markdown>{card.back}</Markdown></div>}
        {!flip && <div className="mt-10 text-sm text-dim">Tap or press space to flip</div>}
      </button>
      <div className="mt-3 flex justify-end"><NarrateButton text={flip ? card.back : card.front} small /></div>
      {flip && (
        <div className="mt-4 grid grid-cols-4 gap-2">
          {([["again", "Again", "text-red-hot"], ["hard", "Hard", "text-warn"], ["good", "Good", "text-bone"], ["easy", "Easy", "text-win"]] as const).map(([g, l, c], k) => (
            <button key={g} className="btn btn-ghost flex-col py-3" onClick={() => grade(g)}>
              <span className={`font-semibold ${c}`}>{l}</span>
              <span className="num text-[10px] text-dim">{k + 1}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
