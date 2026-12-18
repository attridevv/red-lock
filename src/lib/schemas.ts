import { z } from "zod";

/*
 * Shapes Claude must answer in (structured outputs). Kept free of min/max/optional
 * so they compile to strict JSON schema; "missing" is expressed as null.
 */

export const DossierZ = z.object({
  examName: z.string().describe("Official exam name"),
  conductingBody: z.string(),
  summary: z.string().describe("2-3 sentence brief of what this exam is and what it takes to clear it"),
  pattern: z.object({
    durationMin: z.number(),
    totalMarks: z.number(),
    totalQuestions: z.number(),
    mode: z.string().describe("e.g. Computer Based Test, pen & paper, written descriptive"),
    sections: z.array(z.object({ name: z.string(), questions: z.number(), marks: z.number(), note: z.string() })),
    questionTypes: z.array(z.string()),
  }),
  marking: z.object({
    correct: z.number().describe("marks for a correct objective answer"),
    wrong: z.number().describe("marks for a wrong answer, negative number or 0"),
    unattempted: z.number(),
    note: z.string(),
  }),
  cutoffs: z.array(z.object({
    year: z.string(),
    category: z.string().describe("e.g. General/UR, OBC, overall pass mark"),
    value: z.string().describe("cutoff as published, e.g. '93.23 percentile', '98/200', '40%'"),
    marksOutOfTotal: z.number().nullable().describe("cutoff converted to marks out of pattern.totalMarks if possible, else null"),
  })),
  targetMarks: z.number().describe("the score (out of totalMarks) this candidate should aim for in mocks to clear safely, with margin"),
  topics: z.array(z.object({
    id: z.string().describe("short kebab-case id, unique"),
    subject: z.string(),
    name: z.string(),
    weight: z.number().describe("approx share of the paper in percent"),
    yield: z.enum(["high", "medium", "low"]),
    subtopics: z.array(z.string()),
    pyqNote: z.string().describe("how this topic is typically asked in past papers"),
  })),
  strategy: z.array(z.string()).describe("concrete, exam-specific tactics from toppers and analyses"),
  traps: z.array(z.string()).describe("common mistakes and traps that cost marks"),
  resources: z.array(z.object({ title: z.string(), kind: z.string(), why: z.string() })).describe("best books / PYQ sets / channels"),
  sources: z.array(z.object({ title: z.string(), url: z.string() })),
  confidence: z.string().describe("one line: how reliable this research is and what could not be verified"),
});
export type Dossier = z.infer<typeof DossierZ> & { researchedAt: string };

export const PhasesZ = z.object({
  phases: z.array(z.object({
    name: z.string(),
    start: z.string().describe("YYYY-MM-DD"),
    end: z.string().describe("YYYY-MM-DD"),
    goal: z.string(),
    topicIds: z.array(z.string()),
    mocksPerWeek: z.number(),
  })),
  rules: z.array(z.string()).describe("non-negotiable daily rules for this candidate"),
});
export type Phases = z.infer<typeof PhasesZ>;

export const QuestionZ = z.object({
  topicId: z.string(),
  type: z.enum(["single", "multi", "numeric"]),
  stem: z.string().describe("question text, markdown + LaTeX ($...$) allowed"),
  options: z.array(z.string()).describe("4 options for single/multi, empty for numeric"),
  correct: z.array(z.number()).describe("0-based indices of correct options; empty for numeric"),
  numericAnswer: z.number().nullable(),
  tolerance: z.number().nullable(),
  difficulty: z.enum(["easy", "medium", "hard"]),
  explanation: z.string().describe("full worked solution, then the trap"),
  tag: z.string().describe("e.g. 'PYQ-style 2023', 'concept', 'trap'"),
});
export const QuizZ = z.object({ questions: z.array(QuestionZ) });
export type QuestionOut = z.infer<typeof QuestionZ>;

export const CardsZ = z.object({
  cards: z.array(z.object({ topicId: z.string(), front: z.string(), back: z.string() })),
});

export const AssignmentZ = z.object({
  title: z.string(),
  brief: z.string().describe("the assignment, markdown; exam-style long answer / problem set"),
  rubric: z.array(z.object({ criterion: z.string(), marks: z.number() })),
  timeMin: z.number(),
});

export const GradeZ = z.object({
  score: z.number(),
  maxScore: z.number(),
  verdict: z.string().describe("one blunt line"),
  rubric: z.array(z.object({ criterion: z.string(), awarded: z.number(), max: z.number(), comment: z.string() })),
  strengths: z.array(z.string()),
  gaps: z.array(z.string()),
  modelAnswer: z.string().describe("what a full-marks answer looks like, markdown"),
  nextSteps: z.array(z.string()),
});
export type Grade = z.infer<typeof GradeZ>;
