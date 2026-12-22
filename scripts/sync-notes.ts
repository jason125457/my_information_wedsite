/**
 * Copies Podcast and reading notes (library/podcasts/, library/books/) into
 * Supabase `brain_notes`, and the Librarian's tool research (library/research/)
 * into `tool_research`, from a checkout of the private ai-brain repo. ai-brain
 * is the source of truth: every row is rewritten and rows ai-brain no longer
 * has are deleted. Then tidies the library with what the research says
 * (lib/library/tidy.ts). Run by .github/workflows/jobs.yml after `job: collect`.
 * Logs counts only: this repo's Actions logs are public.
 * Run with: AI_BRAIN_DIR=../ai-brain npm run job:sync-notes
 */
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

import { noteFolders, parseNote } from "@/lib/notes/parse";
import { canonicalizeUrl } from "@/lib/library/url";
import { loadLibrary } from "@/lib/library/load";
import { planTidy, videoKey, type ToolSuggestion } from "@/lib/library/tidy";
import { parseResearch } from "@/lib/notes/research";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";

async function main() {
  const root = process.env.AI_BRAIN_DIR;
  if (!root) throw new Error("AI_BRAIN_DIR is not set.");
  const library = path.join(root, "library");
  // A missing library/ means a broken checkout, not "no notes": never wipe the table for it.
  if (!(await stat(library)).isDirectory()) throw new Error("ai-brain library/ not found.");

  const rows = [];
  let skipped = 0;
  for (const folder of Object.keys(noteFolders)) {
    const names = await readdir(path.join(library, folder)).catch(() => [] as string[]);
    for (const name of names.filter((file) => file.endsWith(".md"))) {
      const note = parseNote(`${folder}/${name}`, await readFile(path.join(library, folder, name), "utf8"));
      if (!note) {
        skipped += 1;
        continue;
      }
      rows.push({
        slug: note.slug,
        kind: note.kind,
        title: note.title,
        one_liner: note.oneLiner,
        note_date: note.noteDate,
        sections: note.sections as unknown as Json,
        has_review: note.hasReview,
        synced_at: new Date().toISOString(),
      });
    }
  }

  const admin = createAdminClient();
  if (rows.length) {
    const { error } = await admin.from("brain_notes").upsert(rows);
    if (error) throw new Error(`Unable to save notes: ${error.message}`);
  }

  const { data, error } = await admin.from("brain_notes").select("slug");
  if (error) throw new Error(`Unable to list notes: ${error.message}`);
  const kept = new Set(rows.map((row) => row.slug));
  const stale = data.map((row) => row.slug).filter((slug) => !kept.has(slug));
  if (stale.length) {
    const { error: deleteError } = await admin.from("brain_notes").delete().in("slug", stale);
    if (deleteError) throw new Error(`Unable to delete removed notes: ${deleteError.message}`);
  }

  const { suggestions, ...research } = await syncResearch(admin, library);
  const tidied = await tidyLibrary(admin, suggestions, await readChordVideos(root));
  console.log(JSON.stringify({ notes: rows.length, deleted: stale.length, skipped, research, tidied }));
}

/** Videos Muse has turned into chords (muse/guitar/progressions.json). A missing or broken file only skips this rule. */
async function readChordVideos(root: string) {
  try {
    const entries: Array<{ link?: unknown }> = JSON.parse(await readFile(path.join(root, "muse/guitar/progressions.json"), "utf8"));
    return new Set(entries.flatMap(({ link }) => (typeof link === "string" ? [videoKey(link)] : [])));
  } catch {
    console.error("Unable to read progressions.json; chord videos stay unread.");
    return new Set<string>();
  }
}

async function tidyLibrary(admin: ReturnType<typeof createAdminClient>, research: Map<string, ToolSuggestion | null>, chordVideos: Set<string>) {
  const now = new Date();
  const plan = planTidy({ items: await loadLibrary(admin, 10_000), research, chordVideos, now });
  for (const { id, from, isTool, note } of plan.close) {
    const { error } = await admin
      .from("collection_items")
      .update({ tool_status: "not_needed", tool_status_note: note, ...(isTool ? {} : { is_tool: false }) })
      .eq("id", id)
      .eq("tool_status", from);
    if (error) throw new Error(`Unable to close a tool: ${error.message}`);
  }
  if (plan.read.length) {
    const { error } = await admin.from("collection_items").update({ read_at: now.toISOString() }).in("id", plan.read).is("read_at", null);
    if (error) throw new Error(`Unable to mark cards read: ${error.message}`);
  }
  if (plan.offer.length) {
    const { error } = await admin.from("collection_items").update({ tool_offered_at: now.toISOString() }).in("id", plan.offer);
    if (error) throw new Error(`Unable to offer tools: ${error.message}`);
  }
  return { closed: plan.close.length, read: plan.read.length, offered: plan.offer.length };
}

/**
 * Research notes for cards that still exist; one per card (a later file wins).
 * A note's card is its library/feed/<id>.md link, or else the card whose shared
 * link matches one of the note's URLs (research written without a card link).
 */
async function syncResearch(admin: ReturnType<typeof createAdminClient>, library: string) {
  const { data: cards, error: cardsError } = await admin.from("collection_items").select("id,canonical_url");
  if (cardsError) throw new Error(`Unable to list cards: ${cardsError.message}`);
  const cardIds = new Set(cards.map((card) => card.id));
  const cardsByUrl = new Map(cards.map((card) => [card.canonical_url, card.id]));
  const cardFor = (urls: string[]) => {
    for (const url of urls) {
      try {
        const id = cardsByUrl.get(canonicalizeUrl(url));
        if (id) return id;
      } catch {
        // Not a parsable URL: try the next one.
      }
    }
    return null;
  };

  const rows = new Map<string, { item_id: string; slug: string; title: string; verdict: string | null; sections: Json; synced_at: string }>();
  const suggestions = new Map<string, ToolSuggestion | null>();
  let skipped = 0;
  const names = await readdir(path.join(library, "research")).catch(() => [] as string[]);
  for (const name of names.filter((file) => file.endsWith(".md")).sort()) {
    const note = parseResearch(name, await readFile(path.join(library, "research", name), "utf8"));
    const itemId = note && (note.itemId && cardIds.has(note.itemId) ? note.itemId : cardFor(note.urls));
    if (!note || !itemId) {
      skipped += 1;
      continue;
    }
    suggestions.set(itemId, note.suggestion);
    rows.set(itemId, {
      item_id: itemId,
      slug: note.slug,
      title: note.title,
      verdict: note.verdict,
      sections: note.sections as unknown as Json,
      synced_at: new Date().toISOString(),
    });
  }

  if (rows.size) {
    const { error } = await admin.from("tool_research").upsert([...rows.values()]);
    if (error) throw new Error(`Unable to save research: ${error.message}`);
  }
  const { data, error } = await admin.from("tool_research").select("item_id");
  if (error) throw new Error(`Unable to list research: ${error.message}`);
  const stale = data.map((row) => row.item_id).filter((id) => !rows.has(id));
  if (stale.length) {
    const { error: deleteError } = await admin.from("tool_research").delete().in("item_id", stale);
    if (deleteError) throw new Error(`Unable to delete removed research: ${deleteError.message}`);
  }
  return { saved: rows.size, deleted: stale.length, skipped, suggestions };
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
