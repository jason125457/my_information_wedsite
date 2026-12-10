import type { NoteKind } from "@/lib/supabase/database.types";

export interface NoteSection {
  heading: string;
  body: string;
}

export interface ParsedNote {
  slug: string;
  kind: NoteKind;
  title: string;
  oneLiner: string | null;
  noteDate: string;
  sections: NoteSection[];
  hasReview: boolean;
}

/** ai-brain folders (under library/) that hold notes, and what each one is. */
export const noteFolders: Record<string, NoteKind> = { podcasts: "podcast", books: "book" };

const fileName = /^(podcasts|books)\/(\d{4}-\d{2}-\d{2})-[a-z0-9-]+\.md$/;

/** A review entry Muse writes under 回顧: `- YYYY-MM-DD：…`. The empty template has none. */
const reviewEntry = /^- \d{4}-\d{2}-\d{2}/m;

/**
 * Reads one note (Muse's format, ai-brain projects/feed-redesign.md): `# title`,
 * a one-line gist, then `## sections`. Everything from the first `---` line on
 * is a footer and is dropped. `path` is relative to library/, e.g.
 * podcasts/2026-12-09-some-episode.md. Returns null for files that are not
 * notes (bad file name, transcript, no title), which the sync skips.
 */
export function parseNote(path: string, text: string): ParsedNote | null {
  const match = fileName.exec(path);
  if (!match) return null;

  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const footer = lines.findIndex((line) => line.trim() === "---");
  const body = footer === -1 ? lines : lines.slice(0, footer);

  const titleIndex = body.findIndex((line) => line.startsWith("# "));
  if (titleIndex === -1) return null;
  const title = body[titleIndex].slice(2).trim();
  if (!title) return null;

  const sections: NoteSection[] = [];
  const intro: string[] = [];
  for (const line of body.slice(titleIndex + 1)) {
    if (line.startsWith("## ")) sections.push({ heading: line.slice(3).trim(), body: "" });
    else if (sections.length) sections[sections.length - 1].body += `${line}\n`;
    else intro.push(line);
  }
  for (const section of sections) section.body = section.body.trim();

  const oneLiner = intro.join("\n").trim().split(/\n\s*\n/)[0]?.trim() || null;
  const review = sections.find((section) => section.heading.startsWith("回顧"));

  return {
    slug: path.slice(0, -".md".length),
    kind: noteFolders[match[1]],
    title,
    oneLiner,
    noteDate: match[2],
    sections,
    hasReview: Boolean(review && reviewEntry.test(review.body)),
  };
}
