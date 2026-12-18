"use client";
import { useEffect, useState } from "react";
import { ExternalLink } from "lucide-react";

type Summary = { title: string; extract: string; url: string; thumb?: string };

const cache = new Map<string, Summary | null>();

/** Look the topic up on Wikipedia (free public API, no key, no Claude tokens). */
async function wikiSummary(query: string, subject: string): Promise<Summary | null> {
  const key = `${subject}|${query}`;
  if (cache.has(key)) return cache.get(key)!;
  const search = async (q: string) => {
    const r = await fetch(`https://en.wikipedia.org/w/api.php?action=opensearch&limit=1&namespace=0&format=json&origin=*&search=${encodeURIComponent(q)}`);
    const j = (await r.json()) as [string, string[]];
    return j[1]?.[0] ?? null;
  };
  try {
    const title = (await search(query)) ?? (await search(`${query} ${subject}`));
    if (!title) {
      cache.set(key, null);
      return null;
    }
    const r = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`);
    if (!r.ok) throw new Error();
    const j = (await r.json()) as { title: string; extract: string; content_urls?: { desktop?: { page?: string } }; thumbnail?: { source: string } };
    const out = { title: j.title, extract: j.extract, url: j.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`, thumb: j.thumbnail?.source };
    cache.set(key, out);
    return out;
  } catch {
    cache.set(key, null);
    return null;
  }
}

export function FreePrimer({ exam, subject, name, subtopics }: { exam: string; subject: string; name: string; subtopics: string[] }) {
  const [sum, setSum] = useState<Summary | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    wikiSummary(name, subject).then((s) => live && setSum(s));
    return () => {
      live = false;
    };
  }, [name, subject]);

  const q = (s: string) => encodeURIComponent(s);
  const links = [
    { label: "YouTube lectures", href: `https://www.youtube.com/results?search_query=${q(`${name} ${subject} ${exam} one shot`)}` },
    { label: "Past-year questions (PDF)", href: `https://www.google.com/search?q=${q(`${exam} ${name} previous year questions pdf`)}` },
    { label: "Khan Academy", href: `https://www.khanacademy.org/search?page_search_query=${q(name)}` },
    { label: "NCERT / textbook", href: `https://www.google.com/search?q=${q(`${name} ${subject} NCERT chapter pdf`)}` },
    { label: "Wikipedia", href: sum?.url ?? `https://en.wikipedia.org/w/index.php?search=${q(name)}` },
  ];

  return (
    <section className="card p-5">
      <div className="label mb-3">Free primer · no credit used</div>
      {sum === undefined ? (
        <p className="text-sm text-dim">Looking it up…</p>
      ) : sum ? (
        <div className="flex gap-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {sum.thumb && <img src={sum.thumb} alt="" className="hidden h-20 w-20 shrink-0 rounded-lg border border-line object-cover sm:block" />}
          <div className="min-w-0">
            <div className="font-semibold">{sum.title}</div>
            <p className="mt-1 text-[14.5px] leading-relaxed text-bone/85">{sum.extract}</p>
            <a href={sum.url} target="_blank" rel="noreferrer" className="mt-1 inline-block text-xs text-mute hover:text-bone">Source: Wikipedia →</a>
          </div>
        </div>
      ) : (
        <p className="text-sm text-mute">No encyclopedia entry found for this one. Use the links below.</p>
      )}
      {subtopics.length > 0 && (
        <div className="mt-4 text-sm text-mute">
          <span className="text-bone">Cover:</span> {subtopics.join(" · ")}
        </div>
      )}
      <div className="mt-4 flex flex-wrap gap-1.5">
        {links.map((l) => (
          <a key={l.label} href={l.href} target="_blank" rel="noreferrer" className="chip hover:border-red">
            <ExternalLink className="h-3 w-3 text-red" /> {l.label}
          </a>
        ))}
      </div>
    </section>
  );
}
