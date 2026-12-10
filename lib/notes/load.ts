import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import type { NoteSection } from "@/lib/notes/parse";
import type { Database, NoteKind } from "@/lib/supabase/database.types";

export interface NoteSummary {
  slug: string;
  kind: NoteKind;
  title: string;
  oneLiner: string | null;
  noteDate: string;
  hasReview: boolean;
}

export interface Note extends NoteSummary {
  sections: NoteSection[];
}

export const noteKindLabels: Record<NoteKind, string> = { podcast: "Podcast", book: "書" };

/** Notes newest first, optionally one kind. Read with the user's session, so RLS applies. */
export async function loadNotes(supabase: SupabaseClient<Database>, options: { kind?: NoteKind; limit?: number } = {}): Promise<NoteSummary[]> {
  let query = supabase
    .from("brain_notes")
    .select("slug,kind,title,one_liner,note_date,has_review")
    .order("note_date", { ascending: false })
    .order("slug", { ascending: false })
    .limit(options.limit ?? 500);
  if (options.kind) query = query.eq("kind", options.kind);
  const { data, error } = await query;
  if (error) throw new Error(`Unable to load notes: ${error.message}`);
  return data.map((row) => ({
    slug: row.slug,
    kind: row.kind,
    title: row.title,
    oneLiner: row.one_liner,
    noteDate: row.note_date,
    hasReview: row.has_review,
  }));
}

export async function loadNote(supabase: SupabaseClient<Database>, slug: string): Promise<Note | null> {
  const { data, error } = await supabase
    .from("brain_notes")
    .select("slug,kind,title,one_liner,note_date,has_review,sections")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw new Error(`Unable to load the note: ${error.message}`);
  if (!data) return null;
  return {
    slug: data.slug,
    kind: data.kind,
    title: data.title,
    oneLiner: data.one_liner,
    noteDate: data.note_date,
    hasReview: data.has_review,
    sections: Array.isArray(data.sections) ? (data.sections as unknown as NoteSection[]) : [],
  };
}
