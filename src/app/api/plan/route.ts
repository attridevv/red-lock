import { claudeJSON, jsonRoute } from "@/lib/ai";
import { PhasesZ } from "@/lib/schemas";
import { ctxBlock, PLAN_SYSTEM, type Ctx } from "@/lib/prompts";

export const maxDuration = 300;

export async function POST(req: Request) {
  const { ctx, topics } = (await req.json()) as { ctx: Ctx; topics: { id: string; name: string; subject: string; weight: number; yield: string }[] };
  return jsonRoute((meter) =>
    claudeJSON({
      system: PLAN_SYSTEM,
      user: `${ctxBlock(ctx)}\n\nTopics (id | subject | name | weight% | yield):\n${topics.map((t) => `${t.id} | ${t.subject} | ${t.name} | ${t.weight} | ${t.yield}`).join("\n")}\n\nBuild the plan from ${ctx.today} to the day before ${ctx.examDate}.`,
      schema: PhasesZ,
      meter,
      effort: "low",
    }),
  );
}
