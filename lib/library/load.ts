import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { LibraryItem } from "@/lib/library/search";
import { isLibraryFormat, isLibraryTopic } from "@/lib/library/taxonomy";
import type { Database } from "@/lib/supabase/database.types";

/** The owner's library, newest first. Read with the user's session, so RLS applies. */
export async function loadLibrary(supabase: SupabaseClient<Database>, limit = 1_000): Promise<LibraryItem[]> {
  const { data, error } = await supabase
    .from("collection_items")
    .select(
      "id,url,platform,author,title,summary,key_points,comment_highlights,why_saved,topic,format,tags,status,status_reason,user_note,posted_at,created_at,read_at,is_archived,is_tool,tool_name,tool_status",
    )
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(`Unable to load the collection library: ${error.message}`);

  return (data ?? []).map((row) => ({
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
  }));
}
