import type { NoteSection } from "@/lib/notes/parse";

export interface ParsedResearch {
  slug: string;
  /** The tool card this research is about (collection_items.id). */
  itemId: string;
  title: string;
  verdict: string | null;
  sections: NoteSection[];
}

const fileName = /^([a-z0-9-]+)\.md$/;
const cardLink = /library\/feed\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.md/;
const field = /^- ([^：:]{1,20})[：:]\s*(.*)$/;

/**
 * Reads one Librarian research note (ai-brain projects/librarian-brief.md):
 * `# title`, then top-level `- 欄位：值` lines, each possibly followed by
 * indented sub-items. Each field becomes a section. The card is found from the
 * `library/feed/<id>.md` link the note must carry; notes without one (research
 * written outside the Librarian flow) return null and are skipped.
 */
export function parseResearch(name: string, text: string): ParsedResearch | null {
  const match = fileName.exec(name);
  if (!match) return null;
  const itemId = cardLink.exec(text)?.[1];
  if (!itemId) return null;

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const title = lines.find((line) => line.startsWith("# "))?.slice(2).trim();
  if (!title) return null;

  const sections: NoteSection[] = [];
  for (const line of lines) {
    const top = field.exec(line);
    if (top) {
      sections.push({ heading: top[1].trim(), body: readable(top[2]) });
      continue;
    }
    const last = sections.at(-1);
    if (last && /^\s+\S/.test(line)) last.body = [last.body, readable(line.trim())].filter(Boolean).join("\n");
  }

  const verdict = sections.find((section) => section.heading.startsWith("適不適合"))?.body.split("\n")[0] || null;
  return { slug: match[1], itemId, title, verdict, sections };
}

/** Markdown links become their text and code spans lose their backticks: the page renders plain text. */
function readable(text: string): string {
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/`([^`]*)`/g, "$1").trim();
}
