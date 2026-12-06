/**
 * Collection-library job, run by GitHub Actions (.github/workflows/jobs.yml,
 * `job: collect`). Reads links shared through /api/inbox and summarizes them.
 */
import { getAIModelConfig, getGeminiApiKey, getGeminiMinIntervalMs } from "@/lib/ai/config";
import { GeminiProvider } from "@/lib/ai/provider";
import { LibraryAIEditor } from "@/lib/library/ai";
import { runCollect } from "@/lib/library/collect";
import { createCollectStore } from "@/lib/library/collect-store";
import { fetchPublicPage } from "@/lib/library/safe-fetch";
import { fetchTweet } from "@/lib/library/x-oembed";
import { createAdminClient } from "@/lib/supabase/admin";

async function main() {
  const admin = createAdminClient();
  const provider = new GeminiProvider(getGeminiApiKey(), { minIntervalMs: getGeminiMinIntervalMs() });

  const outcome = await runCollect({
    store: createCollectStore(admin),
    summarizer: new LibraryAIEditor(provider, getAIModelConfig()),
    fetchPage: (pageUrl, platform) => (platform === "x" ? fetchTweet(pageUrl) : fetchPublicPage(pageUrl)),
  });
  console.log(JSON.stringify(outcome, null, 2));
  if (!outcome.idle && outcome.status === "failed") process.exitCode = 1;
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
