/**
 * One-off maintenance: judge "is this a tool" for cards summarized before
 * collect learned to (2026-12-07). Reads only each card's stored fields; no
 * page is fetched and nothing but is_tool / tool_name is written.
 * Run with: npm run job:backfill-tools -- --dry-run   (print, write nothing)
 *           npm run job:backfill-tools                (write)
 * Uses one Gemini request per 20 cards.
 */
import { z } from "zod";

import { getAIModelConfig, getGeminiApiKey, getGeminiMinIntervalMs } from "@/lib/ai/config";
import { GeminiProvider } from "@/lib/ai/provider";
import { toolFields } from "@/lib/library/collect";
import { createAdminClient } from "@/lib/supabase/admin";
import { toolRule } from "@/prompts/collect";

const BATCH = 20;
const answerSchema = z.object({
  items: z.array(z.object({ index: z.number().int().min(0), is_tool: z.boolean(), tool_name: z.string().trim().max(200) })),
});
const instructions = `You sort the reader's saved cards. INPUT: JSON {"items": [...]}, each with an integer "index", "url", "title", "summary", "key_points" and "tags". OUTPUT: JSON {"items": [...]} with exactly one entry per input item, echoing its "index". Use only that item's own fields.
${toolRule}`;

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const admin = createAdminClient();
  const provider = new GeminiProvider(getGeminiApiKey(), { minIntervalMs: getGeminiMinIntervalMs() });
  const { quality } = getAIModelConfig();

  // Cards nobody has judged yet: untouched defaults on a summarized card.
  const { data: cards, error } = await admin
    .from("collection_items")
    .select("id, url, title, summary, key_points, tags")
    .eq("status", "ready")
    .eq("is_tool", false)
    .is("tool_name", null)
    .order("created_at");
  if (error || !cards) throw new Error(`Failed to load cards: ${error?.message}`);

  let tools = 0;
  for (let start = 0; start < cards.length; start += BATCH) {
    const batch = cards.slice(start, start + BATCH);
    const output = await provider.generate({
      model: quality,
      schemaName: "collection_tool_batch",
      schema: answerSchema,
      instructions,
      input: JSON.stringify({
        items: batch.map((card, index) => ({ index, url: card.url, title: card.title, summary: card.summary, key_points: card.key_points, tags: card.tags })),
      }),
      maxOutputTokens: 80 * batch.length + 300,
    });
    for (const answer of output.items) {
      const card = batch[answer.index];
      if (!card) continue;
      const fields = toolFields(answer);
      if (!fields.is_tool) continue;
      tools += 1;
      console.log(`${fields.tool_name}\t${card.title}`);
      if (dryRun) continue;
      const { error: updateError } = await admin
        .from("collection_items")
        .update(fields)
        .eq("id", card.id)
        .eq("is_tool", false); // never overwrite a judgment made meanwhile
      if (updateError) throw new Error(`Failed to update ${card.id}: ${updateError.message}`);
    }
  }
  console.log(JSON.stringify({ checked: cards.length, tools, dryRun }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
