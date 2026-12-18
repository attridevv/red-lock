"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import { BookOpenText, Check, Crosshair, Layers, Send, Sparkles } from "lucide-react";
import { FreePrimer } from "@/components/free-primer";
import { Markdown } from "@/components/markdown";
import { ErrorBox, NarrateButton, PageHead, Spinner, masteryColor, useAIStatus } from "@/components/ui";
import { pct } from "@/lib/engine";
import { useCtx, useMastery, useStreamText } from "@/lib/hooks";
import { addXP, markDone, setState, today, useMission, useStore, type ChatMsg } from "@/lib/store";

export default function LearnPage() {
  return (
    <Suspense>
      <Learn />
    </Suspense>
  );
}

function Learn() {
  const m = useMission();
  const s = useStore();
  const mm = useMastery();
  const params = useSearchParams();
  const router = useRouter();
  const [q, setQ] = useState("");
  const topics = useMemo(() => m?.dossier?.topics ?? [], [m]);
  const sel = topics.find((t) => t.id === params.get("t")) ?? null;

  if (!m) return null;
  if (!m.dossier)
    return (
      <>
        <PageHead kicker="Teacher" title="Learn" />
        <div className="card p-6 text-sm text-mute">Run <Link className="text-red-hot underline" href="/recon?auto=1">recon</Link> first so Red Lock knows the syllabus.</div>
      </>
    );

  const filtered = topics.filter((t) => (t.name + t.subject + t.subtopics.join(" ")).toLowerCase().includes(q.toLowerCase()));
  const subjects = [...new Set(filtered.map((t) => t.subject))];

  return (
    <div>
      <PageHead kicker="Teacher" title={sel ? sel.name : "Learn"} sub={sel ? `${sel.subject} · ${sel.yield} yield · about ${sel.weight}% of the paper · mastery ${pct(mm[sel.id]?.mastery)}` : "Pick a topic. Red Lock teaches it for marks: what's asked, how it's asked, the fastest method, and the traps."} />
      <div className="grid gap-6 lg:grid-cols-[280px_1fr]">
        <aside className={`${sel ? "hidden lg:block" : ""}`}>
          <input className="field mb-3" placeholder="Search topics…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="scroll-thin space-y-4 lg:max-h-[calc(100dvh-220px)] lg:overflow-y-auto lg:pr-1">
            {subjects.map((sub) => (
              <div key={sub}>
                <div className="label mb-1.5">{sub}</div>
                <ul className="space-y-0.5">
                  {filtered.filter((t) => t.subject === sub).map((t) => (
                    <li key={t.id}>
                      <button
                        onClick={() => router.push(`/learn?t=${t.id}`)}
                        className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition ${sel?.id === t.id ? "bg-red/12 text-bone" : "text-mute hover:bg-panel-2 hover:text-bone"}`}
                      >
                        <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: masteryColor(mm[t.id]?.mastery) }} />
                        <span className="min-w-0 flex-1 truncate">{t.name}</span>
                        {s.lessons[`${m.id}:${t.id}`] && <BookOpenText className="h-3.5 w-3.5 shrink-0 text-dim" />}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </aside>
        <div className="min-w-0">
          {sel ? <Lesson key={sel.id} topicId={sel.id} /> : (
            <div className="card hidden p-8 text-center text-mute lg:block">
              <BookOpenText className="mx-auto mb-3 h-8 w-8 text-red" />
              Choose a topic on the left.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function Lesson({ topicId }: { topicId: string }) {
  const m = useMission()!;
  const s = useStore();
  const ctx = useCtx();
  const ai = useAIStatus();
  const t = m.dossier!.topics.find((x) => x.id === topicId)!;
  const key = `${m.id}:${topicId}`;
  const saved = s.lessons[key];
  const lesson = useStreamText();
  const [focus, setFocus] = useState("");
  const md = lesson.busy || lesson.text ? lesson.text : saved?.md ?? "";

  async function teach() {
    if (!ctx) return;
    const text = await lesson.run("/api/lesson", { ctx, topic: t, focus: focus.trim() || undefined });
    if (text) {
      setState((x) => ({ ...x, lessons: { ...x.lessons, [key]: { md: text, at: new Date().toISOString() } } }));
      markDone(`${today()}:learn:${topicId}`);
      addXP(30);
    }
  }

  return (
    <div className="space-y-5">
      <div className="card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <input className="field min-w-0 flex-1" placeholder="Optional focus: e.g. only numericals, derivations, 2023 pattern…" value={focus} onChange={(e) => setFocus(e.target.value)} />
          <button className="btn btn-red" onClick={() => void teach()} disabled={lesson.busy || !ai}>
            <Sparkles className="h-4 w-4" /> {md ? "Re-teach" : "Full lesson (Claude)"}
          </button>
          {md && <NarrateButton text={md} />}
        </div>
        <div className="mt-2 flex flex-wrap gap-1">{t.subtopics.map((x) => <button key={x} className="chip text-[11.5px]" onClick={() => setFocus(x)}>{x}</button>)}</div>
      </div>

      {lesson.error && <ErrorBox msg={lesson.error} onRetry={() => void teach()} />}
      {lesson.busy && !lesson.text && <div className="card p-5"><Spinner label={lesson.status || "Preparing the lesson…"} /></div>}

      {!lesson.busy && <FreePrimer exam={m.dossier!.examName} subject={t.subject} name={t.name} subtopics={t.subtopics} />}

      {md ? (
        <article className="card p-5 sm:p-7">
          {lesson.busy && lesson.status && <div className="mb-3 text-xs text-mute"><Spinner label={lesson.status} /></div>}
          <div className={lesson.busy ? "caret" : ""}><Markdown>{md}</Markdown></div>
          {!lesson.busy && (
            <div className="mt-6 flex flex-wrap gap-2 border-t border-line pt-5">
              <Link href={`/quiz?t=${t.id}`} className="btn btn-red btn-sm"><Crosshair className="h-4 w-4" /> Drill this now</Link>
              <Link href={`/cards?t=${t.id}`} className="btn btn-ghost btn-sm"><Layers className="h-4 w-4" /> Make flashcards</Link>
              <Link href={`/assignments?t=${t.id}`} className="btn btn-ghost btn-sm">Get an assignment</Link>
              {saved && <span className="ml-auto flex items-center gap-1 self-center text-xs text-mute"><Check className="h-3.5 w-3.5 text-win" /> saved {new Date(saved.at).toLocaleDateString()}</span>}
            </div>
          )}
        </article>
      ) : !lesson.busy && (
        <div className="card p-6 text-sm text-mute">
          <div className="mb-2 text-bone">How it&apos;s asked</div>
          {t.pyqNote}
          <div className="mt-4">Start with the free primer above. When you want the full exam-focused lesson, hit <b className="text-bone">Full lesson (Claude)</b>; it&apos;s saved, so you only pay for it once.</div>
        </div>
      )}

      {md && !lesson.busy && <Doubts chatKey={key} lessonMd={md} />}
    </div>
  );
}

function Doubts({ chatKey, lessonMd }: { chatKey: string; lessonMd: string }) {
  const s = useStore();
  const ctx = useCtx();
  const ai = useAIStatus();
  const thread = s.chat[chatKey] ?? [];
  const st = useStreamText();
  const [input, setInput] = useState("");

  async function ask(e: React.FormEvent) {
    e.preventDefault();
    const qn = input.trim();
    if (!qn || !ctx) return;
    setInput("");
    const next: ChatMsg[] = [...thread, { role: "user", content: qn, at: new Date().toISOString() }];
    setState((x) => ({ ...x, chat: { ...x.chat, [chatKey]: next } }));
    const answer = await st.run("/api/coach", { ctx, mode: "chat", messages: next.map(({ role, content }) => ({ role, content })), extra: `The candidate is reading this lesson:\n${lessonMd}` });
    if (answer) setState((x) => ({ ...x, chat: { ...x.chat, [chatKey]: [...next, { role: "assistant", content: answer, at: new Date().toISOString() }] } }));
    st.setText("");
  }

  return (
    <section className="card p-5">
      <div className="label mb-3">Doubts on this lesson</div>
      <div className="space-y-4">
        {thread.map((msg, i) => (
          <div key={i} className={msg.role === "user" ? "ml-auto max-w-[85%] rounded-xl bg-red/15 px-4 py-2.5 text-[15px]" : ""}>
            {msg.role === "user" ? msg.content : (
              <div className="rounded-xl border border-line bg-panel-2 p-4">
                <Markdown>{msg.content}</Markdown>
                <div className="mt-2"><NarrateButton text={msg.content} small /></div>
              </div>
            )}
          </div>
        ))}
        {st.busy && (
          <div className="rounded-xl border border-line bg-panel-2 p-4">
            {st.text ? <div className="caret"><Markdown>{st.text}</Markdown></div> : <Spinner label={st.status || "Thinking…"} />}
          </div>
        )}
        {st.error && <ErrorBox msg={st.error} />}
      </div>
      <form onSubmit={ask} className="mt-4 flex gap-2">
        <input className="field" placeholder="Didn't get something? Ask. No doubt is too small." value={input} onChange={(e) => setInput(e.target.value)} />
        <button className="btn btn-red" disabled={!input.trim() || st.busy || !ai} aria-label="Ask"><Send className="h-4 w-4" /></button>
      </form>
    </section>
  );
}
