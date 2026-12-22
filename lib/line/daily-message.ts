import "server-only";

import type { createAdminClient } from "@/lib/supabase/admin";

type AdminClient = ReturnType<typeof createAdminClient>;

const NEWS_COUNT = 3;
const NOTE_WINDOW_DAYS = 3;
const VERDICT_LENGTH = 100;
const SUMMARY_LENGTH = 80;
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

/**
 * The nightly LINE text. It carries the content itself, so it is useful
 * without opening the site. Null when there is nothing to say.
 */
export function buildDailyMessage({ appUrl, date, storyCount, news, tool, note }: DailyMessageParts): string | null {
  const link = (path: string) => new URL(path, appUrl).toString();
  const sections: string[] = [];

  if (news.length) {
    const items = news.map((story, index) => `${index + 1}. ${story.title}\n${shorten(story.summary, SUMMARY_LENGTH)}\n${story.url}`);
    const more = storyCount - news.length;
    sections.push(["📰 今天的新聞", ...items, ...(more > 0 ? [`還有 ${more} 則：${link("/digest")}`] : [])].join("\n\n"));
  }
  if (tool) {
    sections.push(`🔧 要不要試：${tool.name}\n${shorten(tool.verdict, VERDICT_LENGTH)}\n${link(`/tools/${tool.id}`)}`);
  }
  if (note) {
    sections.push(`🎧 新筆記：${note.title}\n${note.oneLiner}\n${link(`/notes/${note.slug}`)}`);
  }
  if (!sections.length) return null;

  return [`${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))} 晚報`, ...sections].join("\n\n");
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

/** A researched tool the owner has not decided on: the same ones 今天 lists. */
async function loadTool(supabase: AdminClient, date: string): Promise<DailyMessageParts["tool"]> {
  const { data: tools, error } = await supabase
    .from("collection_items")
    .select("id,tool_name")
    .eq("is_tool", true)
    .eq("is_archived", false)
    .in("tool_status", ["unseen", "want_to_try"])
    .order("created_at", { ascending: false });
  if (error) throw new Error(`Unable to load LINE tool: ${error.message}`);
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
