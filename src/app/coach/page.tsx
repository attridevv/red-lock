"use client";
import { useEffect, useRef, useState } from "react";
import { Mic, MicOff, Send, Trash2, Volume2, VolumeX } from "lucide-react";
import { Markdown } from "@/components/markdown";
import { ErrorBox, Logo, NarrateButton, PageHead, Spinner, useAIStatus } from "@/components/ui";
import { weakest } from "@/lib/engine";
import { useCtx, useMastery, useStreamText } from "@/lib/hooks";
import { speak, stopSpeaking } from "@/lib/speech";
import { setState, useMission, useStore, type ChatMsg } from "@/lib/store";

type Rec = { start: () => void; stop: () => void; onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void; onend: () => void; lang: string; interimResults: boolean };

export default function CoachPage() {
  const m = useMission();
  const s = useStore();
  const mm = useMastery();
  const ctx = useCtx();
  const ai = useAIStatus();
  const st = useStreamText();
  const [input, setInput] = useState("");
  const [listening, setListening] = useState(false);
  const rec = useRef<Rec | null>(null);
  const end = useRef<HTMLDivElement>(null);
  const thread: ChatMsg[] = m ? s.chat[m.id] ?? [] : [];

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [thread.length, st.text]);

  if (!m) return null;
  const weak = m.dossier ? weakest(m, mm, 1)[0] : null;
  const quick = [
    "I'm not feeling it today. Talk to me.",
    "Roast my last test, honestly.",
    weak ? `Explain ${weak.name} like I'm hearing it for the first time.` : "What should I study first?",
    "Give me a rapid-fire viva: 5 questions, one at a time.",
    "Am I on track to clear? Be straight with me.",
    "How do toppers use the last 30 days?",
  ];

  async function send(text: string) {
    const q = text.trim();
    if (!q || !ctx || !m) return;
    setInput("");
    stopSpeaking();
    const next: ChatMsg[] = [...thread, { role: "user", content: q, at: new Date().toISOString() }];
    setState((x) => ({ ...x, chat: { ...x.chat, [m.id]: next } }));
    const answer = await st.run("/api/coach", { ctx, mode: "chat", messages: next.map(({ role, content }) => ({ role, content })) });
    if (answer) {
      setState((x) => ({ ...x, chat: { ...x.chat, [m.id]: [...next, { role: "assistant", content: answer, at: new Date().toISOString() }] } }));
      speak(answer);
    }
    st.setText("");
  }

  function toggleMic() {
    if (listening) {
      rec.current?.stop();
      return;
    }
    const W = window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec };
    const Ctor = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!Ctor) {
      alert("Voice input isn't supported in this browser. Try Chrome.");
      return;
    }
    const r = new Ctor();
    r.lang = "en-IN";
    r.interimResults = true;
    r.onresult = (e) => setInput(Array.from(e.results).map((x) => x[0].transcript).join(""));
    r.onend = () => setListening(false);
    rec.current = r;
    setListening(true);
    r.start();
  }

  const narrate = s.settings.narrate;

  return (
    <div className="flex min-h-[calc(100dvh-10rem)] flex-col">
      <PageHead
        kicker="Coach · teacher · critic"
        title="Coach"
        sub="Doubts, strategy, a reality check, or a push when you need one. It knows your exam, your scores and your weak spots."
        right={
          <>
            <button className="btn btn-ghost btn-sm" onClick={() => setState((x) => ({ ...x, settings: { ...x.settings, narrate: !x.settings.narrate } }))} aria-label="Toggle auto narration">
              {narrate ? <Volume2 className="h-4 w-4 text-red" /> : <VolumeX className="h-4 w-4" />} {narrate ? "Voice on" : "Voice off"}
            </button>
            {thread.length > 0 && <button className="btn btn-ghost btn-sm" onClick={() => confirm("Clear this conversation?") && setState((x) => ({ ...x, chat: { ...x.chat, [m.id]: [] } }))} aria-label="Clear chat"><Trash2 className="h-4 w-4" /></button>}
          </>
        }
      />

      <div className="flex-1 space-y-5">
        {thread.length === 0 && !st.busy && (
          <div className="card p-6">
            <div className="mb-4 flex items-center gap-3"><Logo size={36} /><div className="display text-2xl">What do you need?</div></div>
            <div className="flex flex-wrap gap-2">
              {quick.map((q) => <button key={q} className="chip py-2 text-left" onClick={() => void send(q)} disabled={!ai}>{q}</button>)}
            </div>
          </div>
        )}
        {thread.map((msg, i) =>
          msg.role === "user" ? (
            <div key={i} className="ml-auto max-w-[85%] rounded-2xl rounded-br-md bg-red/15 px-4 py-3 text-[15px]">{msg.content}</div>
          ) : (
            <div key={i} className="flex gap-3">
              <div className="mt-1 shrink-0"><Logo size={26} /></div>
              <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-line bg-panel p-4">
                <Markdown>{msg.content}</Markdown>
                <div className="mt-2"><NarrateButton text={msg.content} small /></div>
              </div>
            </div>
          ),
        )}
        {st.busy && (
          <div className="flex gap-3">
            <div className="mt-1 shrink-0"><Logo size={26} /></div>
            <div className="min-w-0 flex-1 rounded-2xl rounded-tl-md border border-line bg-panel p-4">
              {st.status && <div className="mb-2"><Spinner label={st.status} /></div>}
              {st.text ? <div className="caret"><Markdown>{st.text}</Markdown></div> : !st.status && <Spinner label="…" />}
            </div>
          </div>
        )}
        {st.error && <ErrorBox msg={st.error} />}
        <div ref={end} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
        className="sticky bottom-20 mt-6 flex items-end gap-2 rounded-2xl border border-line bg-panel/95 p-2 backdrop-blur lg:bottom-4"
      >
        <button type="button" className={`btn btn-sm ${listening ? "btn-red" : "btn-ghost"}`} onClick={toggleMic} aria-label={listening ? "Stop voice input" : "Voice input"}>
          {listening ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
        </button>
        <textarea
          rows={1}
          className="max-h-40 min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-[15px] outline-none placeholder:text-dim"
          placeholder={listening ? "Listening…" : "Ask a doubt, or tell it how you're doing…"}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
        />
        <button className="btn btn-red btn-sm" disabled={!input.trim() || st.busy || !ai} aria-label="Send"><Send className="h-4 w-4" /></button>
      </form>
    </div>
  );
}
