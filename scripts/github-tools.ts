/**
 * GitHub 每週 5 個, run by GitHub Actions after the weekly review
 * (.github/workflows/jobs.yml, `job: weekly`). Searches GitHub for new AI-tool
 * repos, lets Gemini pick at most five, and saves them as queued collection
 * cards; the next collect run summarizes them. Idempotent: skips the week if
 * picks were saved in the last six days. Logs counts only (public repo).
 */
import { getAIModelConfig, getGeminiApiKey, getGeminiMinIntervalMs } from "@/lib/ai/config";
import { GeminiProvider } from "@/lib/ai/provider";
import {
  mergeCandidates,
  parseSearchResponse,
  pickInput,
  pickInstructions,
  pickNote,
  pickSchema,
  resolvePicks,
  searchQueries,
} from "@/lib/library/github-weekly";
import { canonicalizeUrl } from "@/lib/library/url";
import { createAdminClient } from "@/lib/supabase/admin";

const WEEK_GUARD_MS = 6 * 86_400_000;

async function searchGitHub(query: string, token: string | undefined) {
  const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(query)}&sort=stars&order=desc&per_page=20`;
  const response = await fetch(url, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": "personal-feed",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
  });
  if (!response.ok) throw new Error(`GitHub search failed: ${response.status}`);
  return parseSearchResponse(await response.json());
}

async function main() {
  const admin = createAdminClient();

  const { data: profiles, error: profileError } = await admin.from("profiles").select("id").limit(2);
  if (profileError) throw new Error(`Unable to load the owner profile: ${profileError.message}`);
  if (profiles?.length !== 1) throw new Error("Expected exactly one profile.");
  const profileId = profiles[0].id;

  const since = new Date(Date.now() - WEEK_GUARD_MS).toISOString();
  const { count, error: countError } = await admin
    .from("collection_items")
    .select("id", { count: "exact", head: true })
    .eq("profile_id", profileId)
    .eq("source", "github")
    .gte("created_at", since);
  if (countError) throw new Error(`Unable to check this week's picks: ${countError.message}`);
  if ((count ?? 0) > 0) {
    console.log(JSON.stringify({ skipped: "already_picked_this_week" }));
    return;
  }

  const { data: items, error: itemsError } = await admin
    .from("collection_items")
    .select("canonical_url,is_tool,tool_name,tool_status")
    .eq("profile_id", profileId);
  if (itemsError) throw new Error(`Unable to load the collection: ${itemsError.message}`);
  const known = new Set((items ?? []).map((item) => item.canonical_url));
  const ownerTools = (items ?? [])
    .filter((item) => item.is_tool && item.tool_name)
    .map((item) => ({ name: item.tool_name as string, status: item.tool_status }));

  // One failed topic must not stop the others.
  const lists = [];
  let failedQueries = 0;
  for (const query of searchQueries(new Date())) {
    try {
      lists.push(await searchGitHub(query, process.env.GITHUB_TOKEN));
    } catch (error) {
      failedQueries += 1;
      console.error(error instanceof Error ? error.message : String(error));
    }
  }
  const candidates = mergeCandidates(lists, (url) => known.has(canonicalizeUrl(url)));
  if (candidates.length === 0) {
    console.log(JSON.stringify({ candidates: 0, failedQueries, saved: 0 }));
    if (failedQueries > 0) process.exitCode = 1;
    return;
  }

  const provider = new GeminiProvider(getGeminiApiKey(), { minIntervalMs: getGeminiMinIntervalMs() });
  const output = await provider.generate({
    model: getAIModelConfig().fast,
    schemaName: "github_weekly_picks",
    schema: pickSchema,
    instructions: pickInstructions,
    input: pickInput(candidates, ownerTools),
    maxOutputTokens: 1_000,
  });
  const picks = resolvePicks(output, candidates);

  let saved = 0;
  for (const { repo, reason } of picks) {
    const { error } = await admin.from("collection_items").insert({
      profile_id: profileId,
      url: repo.url,
      canonical_url: canonicalizeUrl(repo.url),
      platform: "github",
      status: "queued",
      source: "github",
      user_note: pickNote(reason),
    });
    if (error && error.code !== "23505") throw new Error(`Unable to save a pick: ${error.message}`);
    if (!error) saved += 1;
  }
  console.log(JSON.stringify({ candidates: candidates.length, failedQueries, picked: picks.length, saved }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
