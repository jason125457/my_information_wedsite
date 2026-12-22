import type { ToolSuggestion } from "@/lib/library/tidy";
import type { NoteSection } from "@/lib/notes/parse";

export interface ParsedResearch {
  slug: string;
  /** The tool card this research names (collection_items.id), when it carries a library/feed/<id>.md link. */
  itemId: string | null;
  /** Every http(s) URL in the note, to find the card by the link that was shared when there is no card link. */
  urls: string[];
  title: string;
  verdict: string | null;
  /** 建議狀態 when it is 不需要 or 不是工具; null leaves the tool to the owner. */
  suggestion: ToolSuggestion | null;
  sections: NoteSection[];
}

const fileName = /^([a-z0-9-]+)\.md$/;
const cardLink = /library\/feed\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\.md/;
const field = /^- ([^：:]{1,20})[：:]\s*(.*)$/;

/**
 * Reads one Librarian research note (ai-brain projects/librarian-brief.md):
 * `# title`, then top-level `- 欄位：值` lines, each possibly followed by
 * indented sub-items. Each field becomes a section. The card is the
 * `library/feed/<id>.md` link the Librarian writes; research written elsewhere
 * (e.g. by Muse) has none, and the sync matches its URLs against the cards'
 * links instead. Returns null for a bad file name or a missing title.
 */
export function parseResearch(name: string, text: string): ParsedResearch | null {
  const match = fileName.exec(name);
  if (!match) return null;
  const itemId = cardLink.exec(text)?.[1] ?? null;
  const urls = [...new Set(text.match(/https?:\/\/[^\s）)」\]>`]+/g) ?? [])];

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
  const advice = /^(不需要|不是工具)——(.+)/.exec(sections.find((section) => section.heading === "建議狀態")?.body ?? "");
  const suggestion = advice && { isTool: advice[1] === "不需要", reason: advice[2].trim().slice(0, 300) };
  return { slug: match[1], itemId, urls, title, verdict, suggestion, sections };
}

/** Markdown links become their text and code spans lose their backticks: the page renders plain text. */
function readable(text: string): string {
  return text.replace(/\[([^\]]+)\]\([^)]*\)/g, "$1").replace(/`([^`]*)`/g, "$1").trim();
}
