// End-to-end smoke test with Claude stubbed out (no API key needed).
// Usage: npm run build && node scripts/e2e.mjs [baseURL]
// Drives: onboarding → recon → plan → war room → learn → drill → mock → cards → assignment → coach → stats,
// on desktop and mobile, and fails on any console error or page error.
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";

const BASE = process.argv[2] ?? "http://localhost:3111";
const OUT = process.env.SHOTS ?? "/tmp/red-lock-shots";
mkdirSync(OUT, { recursive: true });

let server;
if (!process.argv[2]) {
  server = spawn("npx", ["next", "start", "-p", "3111"], { stdio: "ignore", env: { ...process.env, ANTHROPIC_API_KEY: "" } });
  for (let i = 0; i < 60; i++) {
    try {
      await fetch(BASE + "/api/status");
      break;
    } catch {
      await new Promise((r) => setTimeout(r, 500));
    }
  }
}

const today = new Date();
const iso = (d) => d.toISOString().slice(0, 10);
const plus = (n) => iso(new Date(today.getTime() + n * 86400000));

const DOSSIER = {
  examName: "JEE Main 2027",
  conductingBody: "National Testing Agency (NTA)",
  summary: "Computer-based national engineering entrance. Clearing it needs speed, accuracy and full-syllabus coverage across Physics, Chemistry and Maths.",
  pattern: { durationMin: 180, totalMarks: 300, totalQuestions: 75, mode: "Computer Based Test", sections: [{ name: "Physics", questions: 25, marks: 100, note: "20 MCQ + 5 numerical" }, { name: "Chemistry", questions: 25, marks: 100, note: "" }, { name: "Mathematics", questions: 25, marks: 100, note: "" }], questionTypes: ["Single correct MCQ", "Numerical value"] },
  marking: { correct: 4, wrong: -1, unattempted: 0, note: "Negative marking applies to MCQs and numericals." },
  cutoffs: [{ year: "2026", category: "General", value: "93.1 percentile", marksOutOfTotal: 96 }, { year: "2025", category: "General", value: "93.2 percentile", marksOutOfTotal: 94 }],
  targetMarks: 150,
  topics: [
    { id: "kinematics", subject: "Physics", name: "Kinematics", weight: 6, yield: "high", subtopics: ["projectile", "relative motion"], pyqNote: "1-2 Qs, often graphs" },
    { id: "electrostatics", subject: "Physics", name: "Electrostatics", weight: 8, yield: "high", subtopics: ["Gauss law", "capacitors"], pyqNote: "Capacitor networks every year" },
    { id: "organic-basics", subject: "Chemistry", name: "General Organic Chemistry", weight: 7, yield: "high", subtopics: ["inductive effect", "resonance"], pyqNote: "Acidity order questions" },
    { id: "thermo-chem", subject: "Chemistry", name: "Thermodynamics", weight: 5, yield: "medium", subtopics: ["enthalpy", "entropy"], pyqNote: "Numerical on ΔG" },
    { id: "calculus", subject: "Mathematics", name: "Definite Integration", weight: 9, yield: "high", subtopics: ["properties", "area"], pyqNote: "King's property tricks" },
    { id: "matrices", subject: "Mathematics", name: "Matrices & Determinants", weight: 6, yield: "medium", subtopics: ["adjoint", "rank"], pyqNote: "Direct formula Qs" },
  ],
  strategy: ["Attempt Chemistry first", "Never guess numericals blindly"],
  traps: ["Sign errors in work done", "Unit conversion in thermochemistry"],
  resources: [{ title: "NCERT", kind: "book", why: "Chemistry is NCERT-heavy" }],
  sources: [{ title: "NTA JEE Main", url: "https://jeemain.nta.nic.in" }],
  confidence: "High for pattern; cutoffs approximated to marks.",
  researchedAt: new Date().toISOString(),
};

const ndjson = (events) => events.map((e) => JSON.stringify(e)).join("\n") + "\n";
const textStream = (t) => ndjson([{ t: "status", v: "Searching: test" }, ...t.match(/.{1,40}/gs).map((v) => ({ t: "text", v })), { t: "usage", v: { calls: 1, inTok: 1500, outTok: 800, searches: 0, usd: 0.022 } }, { t: "done" }]);

function questions(body) {
  return Array.from({ length: body.count }, (_, i) => {
    const t = body.topics[i % body.topics.length];
    const numeric = i % 5 === 4 && body.types.includes("numeric");
    return numeric
      ? { topicId: t.id, type: "numeric", stem: `Compute $\\int_0^{${i + 1}} 2x\\,dx$.`, options: [], correct: [], numericAnswer: (i + 1) ** 2, tolerance: 0.01, difficulty: "medium", explanation: "Area under $2x$ is $x^2$.\n\nTrap: forgetting limits.", tag: "PYQ-style 2024" }
      : { topicId: t.id, type: "single", stem: `**${t.name}** Q${i + 1}: which is correct? $E = mc^2$`, options: ["Option A", "Option B", "Option C", "Option D"], correct: [i % 4], numericAnswer: null, tolerance: null, difficulty: ["easy", "medium", "hard"][i % 3], explanation: `Because of ${t.name}.\n\nTrap: B looks right.`, tag: "concept" };
  });
}

async function stub(page) {
  await page.route("https://en.wikipedia.org/**", (route) => {
    const u = route.request().url();
    if (u.includes("opensearch")) return route.fulfill({ contentType: "application/json", body: JSON.stringify(["x", ["Gauss's law"], [""], ["https://en.wikipedia.org/wiki/Gauss%27s_law"]]) });
    return route.fulfill({ contentType: "application/json", body: JSON.stringify({ title: "Gauss's law", extract: "In electromagnetism, Gauss's law relates the distribution of electric charge to the resulting electric field.", content_urls: { desktop: { page: "https://en.wikipedia.org/wiki/Gauss%27s_law" } } }) });
  });
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const body = route.request().postDataJSON?.() ?? {};
    const U = { calls: 1, inTok: 2000, outTok: 1000, searches: 0, usd: 0.028 };
    const json = (o) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(url.pathname === "/api/status" ? o : { ...o, _usage: U }) });
    const nd = (s) => route.fulfill({ status: 200, contentType: "application/x-ndjson", body: s });
    switch (url.pathname) {
      case "/api/status": return json({ ai: true, model: "claude-opus-5-5" });
      case "/api/recon": return nd(ndjson([{ t: "phase", v: "Hunting papers" }, { t: "status", v: "Searching: JEE Main 2027 pattern" }, { t: "source", title: "NTA", url: "https://jeemain.nta.nic.in" }, { t: "text", v: "## Notes\nPattern is 75 Qs." }, { t: "phase", v: "Compiling the dossier" }, { t: "dossier", v: DOSSIER }, { t: "done" }]));
      case "/api/plan": return json({ phases: [{ name: "Foundation", start: iso(today), end: plus(30), goal: "Cover high-yield basics", topicIds: ["kinematics", "calculus", "organic-basics"], mocksPerWeek: 1 }, { name: "Grind", start: plus(31), end: plus(80), goal: "PYQs + weak topics", topicIds: ["electrostatics", "thermo-chem", "matrices"], mocksPerWeek: 2 }, { name: "Peak", start: plus(81), end: plus(89), goal: "Full mocks", topicIds: DOSSIER.topics.map((t) => t.id), mocksPerWeek: 4 }], rules: ["30 PYQs a day", "Error log every night"] });
      case "/api/quiz": return json({ questions: questions(body) });
      case "/api/cards": return json({ cards: body.topics.flatMap((t) => [1, 2, 3].map((k) => ({ topicId: t.id, front: `${t.name} fact ${k}?`, back: `Answer ${k}: $a^2+b^2$` }))) });
      case "/api/assignment": return json({ title: "Capacitor networks", brief: "1. Find equivalent capacitance. (5)\n2. Derive energy stored. (5)", rubric: [{ criterion: "Correct method", marks: 5 }, { criterion: "Derivation", marks: 5 }], timeMin: 20 });
      case "/api/grade": return json({ score: 6, maxScore: 10, verdict: "Method right, derivation sloppy.", rubric: [{ criterion: "Correct method", awarded: 4, max: 5, comment: "ok" }, { criterion: "Derivation", awarded: 2, max: 5, comment: "skipped steps" }], strengths: ["Setup"], gaps: ["Missed factor 1/2"], modelAnswer: "$U = \\frac{1}{2}CV^2$", nextSteps: ["Redo 10 PYQs"] });
      case "/api/lesson": return nd(textStream("## The core\nGauss law: $\\oint E\\cdot dA = q/\\epsilon_0$.\n\n## Traps\n- Sign of charge."));
      case "/api/coach": return nd(textStream(body.mode === "briefing" ? "**87 days.** You're below the line. Today: electrostatics PYQs. Move." : body.mode === "debrief" ? "Your accuracy cost you. Fix negatives first." : "Here's the answer: practise more PYQs."));
      default: return route.fallback();
    }
  });
}

const errors = [];
const browser = await chromium.launch();
async function run(name, viewport) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  page.on("console", (m) => m.type() === "error" && errors.push(`[${name}] console: ${m.text()}`));
  page.on("pageerror", (e) => errors.push(`[${name}] pageerror: ${e.message}`));
  page.on("dialog", (d) => d.accept());
  await stub(page);
  const shot = async (n) => (await page.waitForTimeout(450), page.screenshot({ path: `${OUT}/${name}-${n}.png`, fullPage: false }));
  const step = async (label, fn) => {
    try {
      await fn();
    } catch (e) {
      errors.push(`[${name}] step "${label}" failed: ${e.message.split("\n")[0]}`);
      await shot(`FAIL-${label.replace(/\W+/g, "-")}`);
      throw e;
    }
  };

  await step("onboarding", async () => {
    await page.goto(BASE + "/");
    await page.getByRole("heading", { name: /breathe/i }).waitFor();
    await shot("01-onboarding");
    await page.getByRole("button", { name: "JEE Main", exact: true }).click();
    await page.locator("#target").fill("99 percentile");
    await page.getByRole("button", { name: /lock in/i }).click();
  });
  await step("recon", async () => {
    await page.waitForURL(/\/recon/);
    await page.getByRole("heading", { name: "JEE Main 2027" }).waitFor();
    await page.getByText("Syllabus map").waitFor();
    await shot("02-dossier");
  });
  await step("plan", async () => {
    await page.goto(BASE + "/plan?auto=1");
    await page.getByText("Foundation").first().waitFor();
    await shot("03-plan");
  });
  await step("war room", async () => {
    await page.goto(BASE + "/");
    await page.getByText("Today's orders").waitFor();
    await page.getByText(/days to go/).waitFor(); // free briefing, no Claude call
    await shot("04-warroom");
    await page.getByRole("button", { name: /ask claude/i }).click();
    await page.getByText(/You're below the line/).waitFor();
  });
  await step("learn", async () => {
    await page.goto(BASE + "/learn?t=electrostatics");
    await page.getByText(/relates the distribution of electric charge/).waitFor(); // free primer
    await page.getByRole("button", { name: /full lesson/i }).click();
    await page.getByText("Sign of charge").waitFor();
    await page.getByPlaceholder(/didn't get something/i).fill("Why is flux zero?");
    await page.getByRole("button", { name: "Ask" }).click();
    await page.getByText("practise more PYQs").waitFor();
    await shot("05-learn");
  });
  await step("drill", async () => {
    await page.goto(BASE + "/quiz?t=calculus");
    await page.getByRole("button", { name: "5", exact: true }).click();
    await page.getByRole("button", { name: /new questions/i }).click();
    await page.getByText("Exam mode · CBT").waitFor();
    await shot("06-cbt");
    await page.getByRole("button", { name: /^A/ }).first().click(); // Q1 option A (correct)
    await page.getByRole("button", { name: /save & next/i }).click();
    await page.getByRole("button", { name: /^C/ }).first().click(); // Q2 wrong
    await page.getByRole("button", { name: /^mark/i }).click();
    await page.getByRole("button", { name: /save & next/i }).click();
    await page.getByRole("button", { name: /save & next/i }).click();
    await page.locator("#num-ans").fill("25");
    await page.getByRole("button", { name: /save & submit/i }).click();
    await page.getByRole("button", { name: /^submit$/i }).click();
    await page.getByText("The critic's debrief").waitFor();
    await page.getByText(/Negatives cost you/).waitFor(); // free debrief
    await page.getByRole("button", { name: /deep debrief/i }).click();
    await page.getByText("Fix negatives first").waitFor();
    // 2 correct (Q1, Q5 numeric) = 8, 1 wrong = -1 → 7
    const score = await page.locator(".display.text-7xl").first().innerText();
    if (score.trim() !== "7") throw new Error(`expected score 7, got ${score}`);
    await shot("07-result");
  });
  await step("practice", async () => {
    await page.getByRole("button", { name: /retry my mistakes/i }).click();
    await page.getByText("Practice mode").waitFor();
    await page.getByRole("button", { name: /skip & reveal|check/i }).click();
    await page.getByText(/Trap:/).first().waitFor();
    await shot("08-practice");
    await page.getByRole("button", { name: "Quit" }).click();
  });
  await step("mock", async () => {
    await page.goto(BASE + "/mock");
    await page.getByRole("button", { name: /mini/i }).click();
    await page.getByRole("button", { name: /set a new paper/i }).click();
    await page.getByText("Instructions to candidates").waitFor();
    await shot("09-mock-rules");
    await page.getByRole("button", { name: /i am ready/i }).click();
    await page.getByText("Exam mode · CBT").waitFor({ timeout: 8000 });
    await page.getByRole("button", { name: "Submit test" }).first().click({ timeout: 2000 }).catch(async () => {
      await page.getByRole("button", { name: "Question palette" }).click();
      await page.getByRole("button", { name: "Submit test" }).click();
    });
    await page.getByRole("button", { name: /^submit$/i }).click();
    await page.getByText("Mock verdict").waitFor();
    await shot("10-mock-result");
    await page.getByRole("button", { name: /back to mocks/i }).click();
    await page.getByRole("button", { name: /^re-sit$/i }).first().click(); // free
    await page.getByText("Instructions to candidates").waitFor();
    await page.getByRole("button", { name: /not now/i }).click();
  });
  await step("mistakes bank", async () => {
    await page.goto(BASE + "/quiz");
    await page.getByText("Mistakes bank · free").waitFor();
    await page.getByRole("button", { name: /from the bank/i }).click();
    await page.getByText("Exam mode · CBT").waitFor();
    await page.getByRole("button", { name: "Quit" }).click();
  });
  await step("cards", async () => {
    await page.goto(BASE + "/cards?t=kinematics");
    await page.getByRole("button", { name: /generate cards/i }).click();
    await page.getByRole("button", { name: /start review/i }).click();
    await page.getByText("Kinematics fact").first().click();
    await page.getByRole("button", { name: /good/i }).click();
    await shot("11-cards");
  });
  await step("assignment", async () => {
    await page.goto(BASE + "/assignments?t=electrostatics");
    await page.getByRole("button", { name: /new assignment/i }).click();
    await page.getByPlaceholder(/write it like/i).fill("C = C1 + C2 ...");
    await page.getByRole("button", { name: /submit for grading/i }).click();
    await page.getByText("Method right, derivation sloppy.").waitFor();
    await shot("12-graded");
  });
  await step("coach", async () => {
    await page.goto(BASE + "/coach");
    await page.getByText("What do you need?").waitFor();
    await page.getByRole("button", { name: /roast my last test/i }).click();
    await page.getByText("practise more PYQs").waitFor();
    await shot("13-coach");
  });
  await step("stats", async () => {
    await page.goto(BASE + "/stats");
    await page.getByText("The report card").waitFor();
    await page.getByText("Topic mastery").waitFor();
    await page.getByText(/Claude spend/).waitFor();
    const calls = await page.getByText(/all time · \d+ calls/).innerText();
    if (/· 0 calls/.test(calls)) throw new Error("spend meter recorded no calls");
    await shot("14-stats");
  });
  await ctx.close();
}

let failed = false;
for (const [name, vp] of [["desktop", { width: 1440, height: 900 }], ["mobile", { width: 390, height: 844 }]]) {
  try {
    await run(name, vp);
    console.log(`✓ ${name}`);
  } catch {
    failed = true;
    console.log(`✗ ${name}`);
  }
}
await browser.close();
server?.kill();
if (errors.length) {
  console.log(errors.join("\n"));
  process.exit(1);
}
if (failed) process.exit(1);
console.log(`All flows pass, 0 console errors. Screenshots: ${OUT}`);
