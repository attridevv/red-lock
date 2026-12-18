import { claudeJSON, jsonRoute } from "@/lib/ai";
import { GradeZ } from "@/lib/schemas";
import { ctxBlock, GRADE_SYSTEM, type Ctx } from "@/lib/prompts";

export const maxDuration = 300;

export async function POST(req: Request) {
  const { ctx, assignment, submission, images } = (await req.json()) as {
    ctx: Ctx; assignment: { title: string; brief: string; rubric: { criterion: string; marks: number }[] }; submission: string; images?: string[];
  };
  // Photos of handwritten work arrive as data URLs; keep at most 6.
  const imgs = (images ?? []).slice(0, 6).flatMap((u) => {
    const m = /^data:(image\/(?:jpeg|png|webp));base64,(.+)$/.exec(u);
    return m ? [{ media_type: m[1] as "image/jpeg" | "image/png" | "image/webp", data: m[2] }] : [];
  });
  return jsonRoute((meter) =>
    claudeJSON({
      system: GRADE_SYSTEM,
      user: `${ctxBlock(ctx)}\n\n<assignment title="${assignment.title}">\n${assignment.brief}\n</assignment>\n<rubric>\n${assignment.rubric.map((r) => `- ${r.criterion} (${r.marks})`).join("\n")}\n</rubric>\n<submission>\n${submission.slice(0, 30000) || "(typed answer empty)"}\n</submission>${imgs.length ? `\n${imgs.length} photo(s) of the candidate's handwritten work are attached above; read and grade them as part of the submission.` : ""}`,
      images: imgs,
      schema: GradeZ,
      meter,
      effort: "medium",
    }),
  );
}
