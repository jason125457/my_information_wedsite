import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { LibraryItem } from "@/lib/library/search";
import { isLibraryFormat, isLibraryTopic } from "@/lib/library/taxonomy";
import type { NoteSection } from "@/lib/notes/parse";
import type { Database } from "@/lib/supabase/database.types";

const columns =
  "id,url,platform,author,title,summary,key_points,comment_highlights,why_saved,topic,format,tags,status,status_reason,user_note,posted_at,created_at,read_at,is_archived,is_tool,tool_name,tool_status,tool_status_at,tool_offered_at,tool_status_note";

type Row = Database["public"]["Tables"]["collection_items"]["Row"];

/** The owner's library, newest first. Read with the user's session, so RLS applies. */
export async function loadLibrary(supabase: SupabaseClient<Database>, limit = 1_000): Promise<LibraryItem[]> {
  const { data, error } = await supabase
    .from("collection_items")
    .select(columns)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Unable to load the collection library: ${error.message}`);
  return (data ?? []).map(toItem);
}

/** One card, or null when it does not exist or is not the owner's. */
export async function loadLibraryItem(supabase: SupabaseClient<Database>, id: string): Promise<LibraryItem | null> {
  const { data, error } = await supabase.from("collection_items").select(columns).eq("id", id).maybeSingle();
  if (error) throw new Error(`Unable to load the card: ${error.message}`);
  return data ? toItem(data) : null;
}

/** 研究結論 for every researched tool card: card id → the note's 適不適合 line. */
export async function loadResearchVerdicts(supabase: SupabaseClient<Database>): Promise<Record<string, string>> {
  const { data, error } = await supabase.from("tool_research").select("item_id,verdict");
  if (error) throw new Error(`Unable to load tool research: ${error.message}`);
  return Object.fromEntries((data ?? []).map((row) => [row.item_id, row.verdict ?? "已研究"]));
}

export interface ToolResearch {
  title: string;
  verdict: string | null;
  sections: NoteSection[];
  syncedAt: string;
}

/** The full research note for one tool card, or null when the Librarian has not researched it. */
export async function loadToolResearch(supabase: SupabaseClient<Database>, itemId: string): Promise<ToolResearch | null> {
  const { data, error } = await supabase.from("tool_research").select("title,verdict,sections,synced_at").eq("item_id", itemId).maybeSingle();
  if (error) throw new Error(`Unable to load tool research: ${error.message}`);
  if (!data) return null;
  return { title: data.title, verdict: data.verdict, sections: data.sections as unknown as NoteSection[], syncedAt: data.synced_at };
}

type SelectedRow = Omit<Row, "profile_id" | "canonical_url" | "attempts" | "raw_text" | "raw_text_received_at" | "source" | "like_count" | "processed_at">;

function toItem(row: SelectedRow): LibraryItem {
  return {
    id: row.id,
    url: row.url,
    platform: row.platform,
    author: row.author,
    title: row.title,
    summary: row.summary,
    keyPoints: row.key_points ?? [],
    commentHighlights: row.comment_highlights ?? [],
    whySaved: row.why_saved,
    topic: isLibraryTopic(row.topic) ? row.topic : null,
    format: isLibraryFormat(row.format) ? row.format : null,
    tags: row.tags ?? [],
    status: row.status,
    statusReason: row.status_reason,
    userNote: row.user_note,
    postedAt: row.posted_at,
    createdAt: row.created_at,
    readAt: row.read_at,
    isArchived: row.is_archived,
    isTool: row.is_tool,
    toolName: row.tool_name,
    toolStatus: row.tool_status,
    toolStatusAt: row.tool_status_at,
    toolOfferedAt: row.tool_offered_at,
    toolStatusNote: row.tool_status_note,
  };
}
