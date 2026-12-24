import { aiEnabled, claudeJSON, claudeStream, ndjson, noKey } from "@/lib/ai";
import { DossierZ } from "@/lib/schemas";
import { DOSSIER_SYSTEM, RECON_SYSTEM } from "@/lib/prompts";

export const maxDuration = 300; // Vercel Hobby limit

type Body = { exam: string; course: string; examDate: string; target: string; level: string; notes: string; today: string };

export async function POST(req: Request) {
  if (!aiEnabled()) return noKey();
  const b = (await req.json()) as Body;
  const brief = [
    `Exam: ${b.exam}`,
    b.course && `Course / syllabus details: ${b.course}`,
    `Exam date: ${b.examDate} (today: ${b.today})`,
    b.target && `Target: ${b.target}`,
    b.level && `Current level: ${b.level}`,
    b.notes && `Extra notes from candidate: ${b.notes}`,
  ].filter(Boolean).join("\n");

  return ndjson(async (send, meter, signal) => {
    send({ t: "phase", v: "Hunting papers, syllabus and cutoffs" });
    const research = await claudeStream({
      system: RECON_SYSTEM,
      messages: [{ role: "user", content: `${brief}\n\nRun the full recon now.` }],
      emit: send,
      meter,
      effort: "medium",
      searches: 6,
      fetches: 3,
      maxTokens: 12000,
      signal,
    });
    send({ t: "phase", v: "Compiling the dossier" });
    const sourceList = research.sources.slice(0, 25).map((s) => `- ${s.title}: ${s.url}`).join("\n");
    const dossier = await claudeJSON({
      system: DOSSIER_SYSTEM,
      user: `${brief}\n\n<research_notes>\n${research.text}\n</research_notes>\n\n<urls_seen>\n${sourceList}\n</urls_seen>`,
      schema: DossierZ,
      meter,
      effort: "medium",
    });
    send({ t: "dossier", v: { ...dossier, researchedAt: new Date().toISOString() } });
  }, req);
}
