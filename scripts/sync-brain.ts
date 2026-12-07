/**
 * Writes the collection library into a checkout of the private ai-brain repo:
 * one Markdown file per card in library/feed/ (rewritten in full) and the feed
 * block of INDEX.md. Run by .github/workflows/jobs.yml after `job: collect`,
 * which then commits and pushes. Logs counts only: this repo's Actions logs are public.
 * Run with: AI_BRAIN_DIR=../ai-brain npm run job:sync-brain
 */
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { FEED_DIR, renderFeedFiles, renderIndexBlock, replaceIndexBlock, syncedCards } from "@/lib/library/brain";
import { loadLibrary } from "@/lib/library/load";
import { createAdminClient } from "@/lib/supabase/admin";

async function main() {
  const root = process.env.AI_BRAIN_DIR;
  if (!root) throw new Error("AI_BRAIN_DIR is not set.");
  const admin = createAdminClient();

  const cards = syncedCards(await loadLibrary(admin, 10_000));
  const { count, error } = await admin
    .from("collection_items")
    .select("id", { count: "exact", head: true })
    .eq("status", "ready")
    .eq("is_archived", false);
  if (error) throw new Error(`Unable to count cards: ${error.message}`);

  const feedDir = path.join(root, FEED_DIR);
  await rm(feedDir, { recursive: true, force: true });
  await mkdir(feedDir, { recursive: true });
  for (const [file, content] of renderFeedFiles(cards)) await writeFile(path.join(root, file), content);

  const indexPath = path.join(root, "INDEX.md");
  await writeFile(indexPath, replaceIndexBlock(await readFile(indexPath, "utf8"), renderIndexBlock(cards)));

  // Count check (plan v1): Supabase and library/feed/ must agree, or the run fails.
  const written = (await readdir(feedDir)).filter((name) => name.endsWith(".md")).length;
  if (written !== count || written !== cards.length) {
    throw new Error(`Count mismatch: Supabase ${count}, loaded ${cards.length}, written ${written}.`);
  }
  console.log(JSON.stringify({ cards: written, tools: cards.filter((card) => card.isTool).length }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
