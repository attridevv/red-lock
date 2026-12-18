import { claudeJSON, jsonRoute } from "@/lib/ai";
import { QuizZ } from "@/lib/schemas";
import { ctxBlock, QUIZ_SYSTEM, type Ctx } from "@/lib/prompts";

export const maxDuration = 300;

type T = { id: string; subject: string; name: string; subtopics: string[]; pyqNote: string };

export async function POST(req: Request) {
  const { ctx, topics, count, difficulty, types, avoid, section } = (await req.json()) as {
    ctx: Ctx; topics: T[]; count: number; difficulty: string; types: string[]; avoid?: string[]; section?: string;
  };
  const n = Math.max(1, Math.min(25, Math.round(count)));
  return jsonRoute((meter) =>
    claudeJSON({
      system: QUIZ_SYSTEM,
      user: `${ctxBlock(ctx)}\n\n${section ? `This is the "${section}" section of a full mock paper.\n` : ""}Write exactly ${n} questions.\nDifficulty mix: ${difficulty}.\nAllowed question types: ${types.join(", ")}.\nSpread them over these topics (use these topicIds):\n${topics.map((t) => `- ${t.id}: ${t.subject} / ${t.name} (${t.subtopics.join(", ")}). Asked like: ${t.pyqNote}`).join("\n")}${avoid?.length ? `\n\nAlready seen (do not repeat):\n${avoid.slice(0, 60).map((s) => `- ${s}`).join("\n")}` : ""}`,
      schema: QuizZ,
      meter,
      effort: "medium",
    }),
  );
}
