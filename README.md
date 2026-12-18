# Red Lock

> "You should want it as much as you want to breathe." (Tom Platz)

Tell it the exam, the course and the date. Red Lock researches the exam on the web (official notification, syllabus, past papers, cutoffs, topper strategy), builds a dossier and a campaign plan, then teaches, drills, mocks, grades and coaches you every day until exam day.

## What's inside

| Screen | What it does |
|---|---|
| **War Room** `/` | Countdown, readiness score, projected score vs cutoff and safe target, today's orders, coach briefing, attack list |
| **Recon** `/recon` | Claude + web search/fetch research → structured dossier: pattern, marking, cutoffs, topic weightage, how each topic is asked, strategy, traps, sources |
| **Plan** `/plan` | Phase-by-phase campaign to exam day; daily orders adapt to mastery |
| **Learn** `/learn` | Lessons taught for marks (core, PYQ patterns, must-know, worked examples, traps, mnemonics), narration, doubt thread |
| **Drill** `/quiz` | Fresh exam-style questions (single / multi / numerical), exam (timed, negative marking) or practice (instant explanations), retry mistakes |
| **Flashcards** `/cards` | Generated cards + Leitner spaced repetition |
| **Assignments** `/assignments` | Long-form problems, typed or photographed handwritten answers, strict rubric grading + model answer |
| **Mock Exam** `/mock` | Full / half / mini / sectional papers in the real pattern, CBT interface (palette, mark for review, fullscreen, tab-switch log, auto-submit), verdict vs cutoff + critic debrief |
| **Coach** `/coach` | Teacher, critic and motivator chat with your context; voice input + spoken replies |
| **Evaluator** `/stats` | Mock trend vs cutoff, accuracy, speed vs allowance, marks lost to negatives, topic mastery, activity heatmap, settings, backup/restore |

## Stack

Next.js 16 (App Router) · React 19 · TypeScript · Tailwind v4 · `@anthropic-ai/sdk` (Claude Haiku 5.5 by default for low cost; set `REDLOCK_MODEL=claude-opus-5-5` or `claude-sonnet-5-5` for stronger answers; adaptive thinking, structured outputs via zod, web search / web fetch server tools, server-side refusal fallback) · KaTeX math · Web Speech API narration. All progress is stored in the browser (`localStorage` key `redlock-v1`); export/import from the Evaluator page.

## Run

```bash
npm install
cp .env.example .env.local   # add ANTHROPIC_API_KEY
npm run dev                  # http://localhost:3100
```

## Test

```bash
npm run build && npm run test:e2e   # Playwright, Claude stubbed, desktop + mobile, fails on console errors
```

Route `maxDuration` is up to 800 s (recon); on Vercel this needs Fluid compute (default on new projects).
