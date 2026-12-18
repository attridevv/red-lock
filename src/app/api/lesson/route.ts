import { aiEnabled, claudeStream, ndjson, noKey } from "@/lib/ai";
import { ctxBlock, LESSON_SYSTEM, type Ctx } from "@/lib/prompts";

export const maxDuration = 300;

export async function POST(req: Request) {
  if (!aiEnabled()) return noKey();
  const { ctx, topic, focus } = (await req.json()) as {
    ctx: Ctx;
    topic: { subject: string; name: string; subtopics: string[]; pyqNote: string };
    focus?: string;
  };
  return ndjson(async (send, meter, signal) => {
    await claudeStream({
      system: LESSON_SYSTEM,
      messages: [{
        role: "user",
        content: `${ctxBlock(ctx)}\n\nTeach: ${topic.subject} / ${topic.name}\nSubtopics: ${topic.subtopics.join(", ")}\nHow it's asked: ${topic.pyqNote}${focus ? `\nFocus on: ${focus}` : ""}`,
      }],
      emit: send,
      meter,
      effort: "low",
      maxTokens: 8000,
      signal,
    });
  }, req);
}
