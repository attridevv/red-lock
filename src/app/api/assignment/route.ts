import { claudeJSON, jsonRoute } from "@/lib/ai";
import { AssignmentZ } from "@/lib/schemas";
import { ASSIGN_SYSTEM, ctxBlock, type Ctx } from "@/lib/prompts";

export const maxDuration = 300;

export async function POST(req: Request) {
  const { ctx, topic } = (await req.json()) as { ctx: Ctx; topic: { subject: string; name: string; subtopics: string[]; pyqNote: string } };
  return jsonRoute((meter) =>
    claudeJSON({
      system: ASSIGN_SYSTEM,
      user: `${ctxBlock(ctx)}\n\nAssignment topic: ${topic.subject} / ${topic.name}\nSubtopics: ${topic.subtopics.join(", ")}\nHow it's asked: ${topic.pyqNote}`,
      schema: AssignmentZ,
      meter,
      effort: "low",
    }),
  );
}
