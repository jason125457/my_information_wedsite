import { Fragment, type ReactNode } from "react";

type Block = { type: "ul" | "ol" | "quote" | "p"; lines: string[] };

const patterns = { ul: /^[-*] /, ol: /^\d+\. /, quote: /^> ?/ } as const;

/**
 * Renders one note section. Muse writes plain Markdown with only lists, numbered
 * lists, quotes and paragraphs, so this handles just those (no HTML is ever
 * injected); anything else shows as text.
 */
export function NoteBody({ text }: { text: string }) {
  const blocks: Block[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) {
      blocks.push({ type: "p", lines: [] });
      continue;
    }
    const type = (Object.keys(patterns) as (keyof typeof patterns)[]).find((key) => patterns[key].test(line)) ?? "p";
    const content = type === "p" ? line : line.replace(patterns[type], "");
    const last = blocks.at(-1);
    if (last && last.type === type && (type !== "p" || last.lines.length)) last.lines.push(content);
    else blocks.push({ type, lines: [content] });
  }

  return (
    <div className="space-y-3 text-[16px] leading-[1.8] [overflow-wrap:anywhere]">
      {blocks.filter((block) => block.lines.length).map((block, index) => {
        if (block.type === "ul") return <ul key={index} className="list-disc space-y-1.5 pl-5">{block.lines.map((line, i) => <li key={i}>{linkify(line)}</li>)}</ul>;
        if (block.type === "ol") return <ol key={index} className="list-decimal space-y-1.5 pl-5">{block.lines.map((line, i) => <li key={i}>{linkify(line)}</li>)}</ol>;
        if (block.type === "quote") return <blockquote key={index} className="border-l-2 border-[var(--accent)] pl-4 font-serif text-[17px]">{block.lines.map((line, i) => <p key={i}>{linkify(line)}</p>)}</blockquote>;
        return <p key={index}>{linkify(block.lines.join(""))}</p>;
      })}
    </div>
  );
}

/** Bare http(s) URLs become links; the rest stays text. */
function linkify(text: string): ReactNode {
  return text.split(/(https?:\/\/[^\s）)」]+)/).map((part, index) =>
    index % 2 ? (
      <a key={index} href={part} target="_blank" rel="noreferrer" className="text-[var(--accent)] underline underline-offset-2">
        {part}
      </a>
    ) : (
      <Fragment key={index}>{part}</Fragment>
    ),
  );
}
