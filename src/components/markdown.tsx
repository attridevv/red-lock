"use client";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import remarkMath from "remark-math";
import rehypeKatex from "rehype-katex";

/** Claude sometimes writes \( \) / \[ \] delimiters; remark-math wants $ / $$. */
function normalizeMath(s: string) {
  return s.replace(/\\\[([\s\S]*?)\\\]/g, (_, m) => `$$${m}$$`).replace(/\\\(([\s\S]*?)\\\)/g, (_, m) => `$${m}$`);
}

export function Markdown({ children, className = "" }: { children: string; className?: string }) {
  return (
    <div className={`prose-rl ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[[rehypeKatex, { throwOnError: false, strict: "ignore" }]]}
        components={{ a: (p) => <a {...p} target="_blank" rel="noreferrer" /> }}
      >
        {normalizeMath(children)}
      </ReactMarkdown>
    </div>
  );
}

/** Inline variant for short strings (options, card faces): no block margins. */
export function Inline({ children }: { children: string }) {
  return <Markdown className="[&_p]:my-0 leading-relaxed">{children}</Markdown>;
}
