"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { addDays, setState, today, uid, type Mission } from "@/lib/store";
import { Logo } from "./ui";

const PICKS = ["JEE Main", "JEE Advanced", "NEET UG", "UPSC CSE Prelims", "CAT", "GATE CSE", "SSC CGL", "CUET UG", "CA Foundation", "University semester exam"];
const LEVELS = ["Starting from zero", "Know the basics", "Syllabus done, need practice", "Revising, need to peak"];

export function Onboarding() {
  const router = useRouter();
  const [f, setF] = useState({
    exam: "",
    course: "",
    examDate: addDays(today(), 90),
    target: "",
    level: LEVELS[1],
    hoursPerDay: 6,
    notes: "",
  });
  const set = <K extends keyof typeof f>(k: K, v: (typeof f)[K]) => setF((p) => ({ ...p, [k]: v }));
  const valid = f.exam.trim().length > 1 && f.examDate > today();

  function start(e: React.FormEvent) {
    e.preventDefault();
    if (!valid) return;
    const m: Mission = { id: uid(), ...f, exam: f.exam.trim(), course: f.course.trim(), target: f.target.trim(), notes: f.notes.trim(), createdAt: new Date().toISOString() };
    setState((s) => ({ ...s, missions: [...s.missions, m], missionId: m.id }));
    router.push("/recon?auto=1");
  }

  return (
    <div className="mx-auto max-w-3xl">
      <div className="rise mb-10 mt-4">
        <div className="mb-6 flex items-center gap-3 text-bone">
          <Logo size={44} />
          <span className="label">Red Lock · exam war room</span>
        </div>
        <h1 className="display text-5xl sm:text-7xl">
          Want it as much
          <br />
          as you want <span className="text-red">to breathe.</span>
        </h1>
        <div className="label mt-3">Tom Platz</div>
        <p className="mt-5 max-w-xl text-[16px] leading-relaxed text-mute">
          Name the exam, the course and the date. Red Lock searches the web for the syllabus, past papers, cutoffs and topper
          strategy, then teaches, drills, mocks and grades you every day until you clear it.
        </p>
      </div>

      <form onSubmit={start} className="card rise space-y-6 p-5 sm:p-7" style={{ animationDelay: ".08s" }}>
        <div>
          <label className="label" htmlFor="exam">The exam</label>
          <input id="exam" className="field mt-2 text-lg" placeholder="e.g. JEE Main 2027, NEET UG, B.Tech Sem 4 Data Structures…" value={f.exam} onChange={(e) => set("exam", e.target.value)} autoFocus />
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {PICKS.map((p) => (
              <button type="button" key={p} className="chip" data-on={f.exam === p} onClick={() => set("exam", p)}>{p}</button>
            ))}
          </div>
        </div>

        <div>
          <label className="label" htmlFor="course">Course / syllabus <span className="normal-case tracking-normal text-dim">(paste it, or describe it. Leave it blank for national exams)</span></label>
          <textarea id="course" className="field mt-2 min-h-24" placeholder="University, course code, units, textbook, professor's notes… anything that narrows it down." value={f.course} onChange={(e) => set("course", e.target.value)} />
        </div>

        <div className="grid gap-5 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="date">Exam date</label>
            <input id="date" type="date" className="field num mt-2" min={addDays(today(), 1)} value={f.examDate} onChange={(e) => set("examDate", e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="target">Target</label>
            <input id="target" className="field mt-2" placeholder="e.g. 99 percentile, AIR under 5000, 80%+" value={f.target} onChange={(e) => set("target", e.target.value)} />
          </div>
        </div>

        <div>
          <div className="label">Where you stand</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {LEVELS.map((l) => (
              <button type="button" key={l} className="chip" data-on={f.level === l} onClick={() => set("level", l)}>{l}</button>
            ))}
          </div>
        </div>

        <div>
          <label className="label" htmlFor="hours">Hours per day you will give: <span className="num text-bone">{f.hoursPerDay}h</span></label>
          <input id="hours" type="range" min={1} max={14} value={f.hoursPerDay} onChange={(e) => set("hoursPerDay", Number(e.target.value))} className="mt-3 w-full accent-[#e3172e]" />
        </div>

        <div>
          <label className="label" htmlFor="notes">Anything else</label>
          <input id="notes" className="field mt-2" placeholder="Weak in organic chem, drop year, attempt 2, coaching notes…" value={f.notes} onChange={(e) => set("notes", e.target.value)} />
        </div>

        <button className="btn btn-red w-full py-3.5 text-base" disabled={!valid}>
          Lock in & start recon <ArrowRight className="h-4 w-4" />
        </button>
      </form>
    </div>
  );
}
