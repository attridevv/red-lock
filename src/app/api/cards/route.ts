import { claudeJSON, jsonRoute } from "@/lib/ai";
import { CardsZ } from "@/lib/schemas";
import { CARDS_SYSTEM, ctxBlock, type Ctx } from "@/lib/prompts";

export const maxDuration = 300;

export async function POST(req: Request) {
  const { ctx, topics, count, existing } = (await req.json()) as {
    ctx: Ctx; topics: { id: string; subject: string; name: string; subtopics: string[] }[]; count: number; existing: string[];
  };
  const n = Math.max(4, Math.min(40, Math.round(count)));
  return jsonRoute((meter) =>
    claudeJSON({
      system: CARDS_SYSTEM,
      user: `${ctxBlock(ctx)}\n\nMake ${n} flashcards across these topics (use these topicIds):\n${topics.map((t) => `- ${t.id}: ${t.subject} / ${t.name} (${t.subtopics.join(", ")})`).join("\n")}${existing.length ? `\n\nExisting cards (skip these):\n${existing.slice(0, 80).map((s) => `- ${s}`).join("\n")}` : ""}`,
      schema: CardsZ,
      meter,
      effort: "low",
    }),
  );
}
