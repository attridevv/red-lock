"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  BookOpenText, Crosshair, FileText, Gauge, Layers, LineChart, Map, Menu, MessageSquareText, Radar, Timer, X,
} from "lucide-react";
import { daysBetween, today, useHydrated, useMission } from "@/lib/store";
import { Logo, useAIStatus } from "./ui";

const NAV = [
  { href: "/", label: "War Room", icon: Gauge },
  { href: "/recon", label: "Recon", icon: Radar },
  { href: "/plan", label: "Plan", icon: Map },
  { href: "/learn", label: "Learn", icon: BookOpenText },
  { href: "/quiz", label: "Drill", icon: Crosshair },
  { href: "/cards", label: "Flashcards", icon: Layers },
  { href: "/assignments", label: "Assignments", icon: FileText },
  { href: "/mock", label: "Mock Exam", icon: Timer },
  { href: "/coach", label: "Coach", icon: MessageSquareText },
  { href: "/stats", label: "Evaluator", icon: LineChart },
];
const TABS = ["/", "/learn", "/quiz", "/mock", "/coach"];

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const mission = useMission();
  const hydrated = useHydrated();
  const ai = useAIStatus();
  const [open, setOpen] = useState(false);
  const left = mission ? daysBetween(today(), mission.examDate) : null;
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const gated = hydrated && !mission && path !== "/";

  return (
    <div className="relative z-10 flex min-h-dvh">
      {/* Sidebar (desktop) */}
      <aside className="sticky top-0 hidden h-dvh w-60 shrink-0 flex-col border-r border-line bg-ink/80 px-3 py-5 backdrop-blur lg:flex">
        <Link href="/" className="mb-7 flex items-center gap-2.5 px-2 text-bone">
          <Logo size={30} />
          <span className="display text-2xl tracking-wide">Red Lock</span>
        </Link>
        <nav className="flex flex-col gap-0.5">
          {NAV.map(({ href, label, icon: Icon }) => (
            <Link
              key={href}
              href={href}
              className={`group flex items-center gap-3 rounded-lg px-3 py-2 text-[14px] transition ${
                isActive(href) ? "bg-red/12 text-bone" : "text-mute hover:bg-panel-2 hover:text-bone"
              }`}
            >
              <Icon className={`h-4 w-4 ${isActive(href) ? "text-red" : ""}`} />
              {label}
              {isActive(href) && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-red" />}
            </Link>
          ))}
        </nav>
        {mission && left != null && (
          <div className="mt-auto rounded-xl border border-line p-3">
            <div className="label">{mission.dossier?.examName ?? mission.exam}</div>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="display text-4xl text-red">{Math.max(0, left)}</span>
              <span className="text-xs text-mute">days left</span>
            </div>
          </div>
        )}
        <p className="mt-4 px-2 text-[11px] leading-snug text-dim">
          &ldquo;You should want it as much as you want to breathe.&rdquo;
          <span className="mt-1 block text-mute">Tom Platz</span>
        </p>
      </aside>

      {/* Mobile top bar */}
      <div className="fixed inset-x-0 top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-ink/90 px-4 backdrop-blur lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <Logo size={24} />
          <span className="display text-xl">Red Lock</span>
        </Link>
        <div className="flex items-center gap-3">
          {left != null && <span className="num text-sm text-red">D-{Math.max(0, left)}</span>}
          <button className="p-1" aria-label="Menu" onClick={() => setOpen(true)}>
            <Menu className="h-5 w-5" />
          </button>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 bg-ink/95 p-5 backdrop-blur lg:hidden" onClick={() => setOpen(false)}>
          <div className="mb-6 flex items-center justify-between">
            <span className="display text-2xl">Menu</span>
            <button aria-label="Close menu"><X className="h-6 w-6" /></button>
          </div>
          <nav className="grid grid-cols-2 gap-2">
            {NAV.map(({ href, label, icon: Icon }) => (
              <Link key={href} href={href} className={`card flex items-center gap-3 p-4 ${isActive(href) ? "border-red" : ""}`}>
                <Icon className="h-5 w-5 text-red" />
                <span className="text-[15px]">{label}</span>
              </Link>
            ))}
          </nav>
        </div>
      )}

      <main className="min-w-0 flex-1 px-4 pb-28 pt-20 sm:px-6 lg:px-10 lg:pb-12 lg:pt-8">
        <div className="mx-auto max-w-6xl">
          {ai === false && (
            <div className="mb-5 rounded-xl border border-warn/40 bg-warn/10 px-4 py-3 text-sm text-bone">
              <b className="text-warn">Claude isn&apos;t connected.</b> Add <code className="num">ANTHROPIC_API_KEY</code> to the server
              environment and restart. Until then, research, lessons, quizzes and grading can&apos;t run. Your saved progress still works.
            </div>
          )}
          {gated ? (
            <div className="card-hot mx-auto mt-10 max-w-lg p-8 text-center">
              <div className="mx-auto mb-4 w-fit"><Logo size={48} /></div>
              <div className="display text-3xl">No mission yet</div>
              <p className="mt-2 text-mute">Declare the exam and the date first. Everything else is built around it.</p>
              <Link href="/" className="btn btn-red mt-5">Declare the target</Link>
            </div>
          ) : (
            children
          )}
        </div>
      </main>

      {/* Mobile tabs */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-ink/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        {TABS.map((href) => {
          const item = NAV.find((n) => n.href === href)!;
          const Icon = item.icon;
          return (
            <Link key={href} href={href} className={`flex flex-col items-center gap-1 py-2.5 text-[10.5px] ${isActive(href) ? "text-bone" : "text-mute"}`}>
              <Icon className={`h-5 w-5 ${isActive(href) ? "text-red" : ""}`} />
              {item.label}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
