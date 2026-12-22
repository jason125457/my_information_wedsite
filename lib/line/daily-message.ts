import "server-only";

import { isWaiting } from "@/lib/library/tidy";
import type { FlexMessage } from "@/lib/line/push";
import { externalLink } from "@/lib/line/rich-menu";
import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

const NEWS_COUNT = 3;
const NOTE_WINDOW_DAYS = 3;
const VERDICT_LENGTH = 100;
const SUMMARY_LENGTH = 80;
const ALT_TEXT_LENGTH = 200;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface DailyMessageParts {
  appUrl: string;
  /** Taipei date, YYYY-MM-DD. */
  date: string;
  /** Every story in today's digest; `news` holds only the first few. */
  storyCount: number;
  news: { title: string; summary: string; url: string }[];
  tool?: { id: string; name: string; verdict: string };
  note?: { slug: string; title: string; oneLiner: string };
}

/** Colours of the LINE menu picture (assets/line/menu.svg). */
const COLOR = { dark: "#123a35", cream: "#fdf3d8", accent: "#1f6a5c", ink: "#17332e", muted: "#5b716c", line: "#e8dfca", panel: "#fbf0d6" };

const text = (value: string, style: object = {}) => ({ type: "text", text: value, wrap: true, size: "sm", color: COLOR.ink, ...style });
const heading = (value: string) => text(value, { size: "xs", weight: "bold", color: COLOR.accent });
/** URL encodes other characters, which LINE rejects together with the whole message. */
const open = (label: string, url: string) => ({ type: "uri", label, uri: new URL(url).toString() });
const button = (label: string, url: string) => ({
  type: "button",
  style: "primary",
  height: "sm",
  margin: "md",
  color: COLOR.dark,
  action: open(label, externalLink(url)),
});

/**
 * The nightly LINE card. It carries the content itself, so it is useful
 * without opening the site. Null when there is nothing to say.
 */
export function buildDailyMessage({ appUrl, date, storyCount, news, tool, note }: DailyMessageParts): FlexMessage | null {
  const link = (path: string) => new URL(path, appUrl).toString();
  const sections: object[] = [];

  if (news.length) {
    const more = storyCount - news.length;
    sections.push({
      type: "box",
      layout: "vertical",
      spacing: "md",
      contents: [
        heading("今天的新聞"),
        ...news.flatMap((story, index) => [
          ...(index ? [{ type: "separator", color: COLOR.line }] : []),
          {
            type: "box",
            layout: "vertical",
            spacing: "xs",
            action: open("看原文", story.url),
            contents: [
              text(`${story.title} ›`, { weight: "bold" }),
              ...(story.summary.trim() ? [text(shorten(story.summary, SUMMARY_LENGTH), { size: "xs", color: COLOR.muted })] : []),
            ],
          },
        ]),
        ...(more > 0
          ? [text(`還有 ${more} 則 ›`, { size: "xs", weight: "bold", color: COLOR.accent, action: open("看全部", externalLink(link("/digest"))) })]
          : []),
      ],
    });
  }
  const panel = (contents: object[]) => ({
    type: "box",
    layout: "vertical",
    spacing: "sm",
    paddingAll: "lg",
    cornerRadius: "md",
    backgroundColor: COLOR.panel,
    contents,
  });
  if (tool) {
    sections.push(
      panel([heading(`要不要試：${tool.name}`), text(shorten(tool.verdict, VERDICT_LENGTH)), button("看研究", link(`/tools/${tool.id}`))]),
    );
  }
  if (note) {
    sections.push(
      panel([heading("新筆記"), text(note.title, { weight: "bold" }), text(note.oneLiner), button("看筆記", link(`/notes/${note.slug}`))]),
    );
  }
  if (!sections.length) return null;

  const title = `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} 晚報`;
  const lead = news[0]?.title ?? (tool ? `要不要試 ${tool.name}` : `新筆記 ${note!.title}`);
  return {
    type: "flex",
    altText: shorten(`${title}：${lead}`, ALT_TEXT_LENGTH),
    contents: {
      type: "bubble",
      header: {
        type: "box",
        layout: "vertical",
        backgroundColor: COLOR.dark,
        contents: [text(title, { size: "lg", weight: "bold", color: COLOR.cream })],
      },
      body: { type: "box", layout: "vertical", spacing: "xl", backgroundColor: "#ffffff", contents: sections },
    },
  };
}

/** Cuts at the last sentence end that fits, else at the limit with an ellipsis. */
export function shorten(text: string, limit: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= limit) return clean;
  const head = clean.slice(0, limit);
  const end = Math.max(head.lastIndexOf("。"), head.lastIndexOf("；"));
  return end >= limit / 3 ? `${head.slice(0, end)}。` : `${head}…`;
}

/** Tools waiting on a decision take turns, one a day, so an ignored one does not block the rest. */
export function pickOfTheDay<T>(items: T[], date: string): T | undefined {
  return items[(Date.parse(date) / DAY_MS) % items.length];
}

/** Reads what tonight's message needs. `storyIds` is the digest in display order. */
export async function loadDailyMessageParts(
  supabase: AdminClient,
  { appUrl, date, storyIds }: { appUrl: string; date: string; storyIds: string[] },
): Promise<DailyMessageParts> {
  const [news, tool, note] = await Promise.all([
    loadNews(supabase, storyIds),
    loadTool(supabase, date),
    loadNote(supabase, date),
  ]);
  return { appUrl, date, storyCount: storyIds.length, news, tool, note };
}

/**
 * The digest's most important stories. final_score cannot rank them: it is
 * capped at 100 and many stories reach the cap. Ties keep the digest order.
 * One per topic, so two reports of one event do not take two of the places.
 */
async function loadNews(supabase: AdminClient, ids: string[]): Promise<DailyMessageParts["news"]> {
  if (!ids.length) return [];
  const { data, error } = await supabase.from("stories").select("id,title,summary,primary_url,primary_topic_id,importance,information_value").in("id", ids);
  if (error) throw new Error(`Unable to load LINE news: ${error.message}`);
  const topics = new Set<string>();
  return data
    .sort(
      (first, second) =>
        second.importance - first.importance ||
        second.information_value - first.information_value ||
        ids.indexOf(first.id) - ids.indexOf(second.id),
    )
    .filter((story) => !topics.has(story.primary_topic_id) && topics.add(story.primary_topic_id))
    .slice(0, NEWS_COUNT)
    .map((story) => ({ title: story.title, summary: story.summary, url: story.primary_url }));
}

/** One of the tools waiting for a decision: the same batch 今天 lists. */
async function loadTool(supabase: AdminClient, date: string): Promise<DailyMessageParts["tool"]> {
  const { data: offered, error } = await supabase
    .from("collection_items")
    .select("id,tool_name,tool_status,tool_status_at,tool_offered_at")
    .eq("is_tool", true)
    .eq("is_archived", false)
    .not("tool_offered_at", "is", null)
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Unable to load LINE tool: ${error.message}`);
  const tools = offered.filter((row) => isWaiting({ toolStatus: row.tool_status, toolStatusAt: row.tool_status_at, toolOfferedAt: row.tool_offered_at }));
  if (!tools.length) return undefined;

  const { data: research, error: researchError } = await supabase
    .from("tool_research")
    .select("item_id,verdict")
    .in("item_id", tools.map((tool) => tool.id));
  if (researchError) throw new Error(`Unable to load LINE tool research: ${researchError.message}`);

  const verdicts = new Map(research.map((row) => [row.item_id, row.verdict]));
  const waiting = tools.flatMap((tool) => {
    const verdict = verdicts.get(tool.id);
    return verdict && tool.tool_name ? [{ id: tool.id, name: tool.tool_name, verdict }] : [];
  });
  return pickOfTheDay(waiting, date);
}

/** The newest note of the last few days that no earlier message carried (job_runs.metadata.lineNote). */
async function loadNote(supabase: AdminClient, date: string): Promise<DailyMessageParts["note"]> {
  const since = new Date(Date.parse(date) - NOTE_WINDOW_DAYS * DAY_MS).toISOString().slice(0, 10);
  const [notes, jobs] = await Promise.all([
    supabase
      .from("brain_notes")
      .select("slug,title,one_liner")
      .gte("note_date", since)
      .order("note_date", { ascending: false })
      .order("slug", { ascending: false }),
    supabase
      .from("job_runs")
      .select("metadata")
      .eq("job_type", "daily_digest")
      .order("started_at", { ascending: false })
      .limit(NOTE_WINDOW_DAYS * 3),
  ]);
  if (notes.error) throw new Error(`Unable to load LINE note: ${notes.error.message}`);
  if (jobs.error) throw new Error(`Unable to load LINE history: ${jobs.error.message}`);

  const sent = new Set(jobs.data.map(({ metadata }) => (metadata as { lineNote?: string } | null)?.lineNote));
  const note = notes.data.find((row) => row.one_liner && !sent.has(row.slug));
  return note ? { slug: note.slug, title: note.title, oneLiner: note.one_liner! } : undefined;
}
