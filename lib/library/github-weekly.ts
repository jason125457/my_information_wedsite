import { z } from "zod";

/**
 * GitHub 每週 5 個 (weekly job): new, fast-growing AI-tool repos from GitHub's
 * official search API, of which Gemini picks at most five for the owner. The
 * picks become ordinary collection cards (status queued), so the next collect
 * run summarizes them and marks them as tools like a shared link.
 */

export const GITHUB_TOPICS = ["claude-code", "claude-skills", "agent-skills", "mcp", "ai-agents"] as const;
export const MAX_PICKS = 5;
const MAX_CANDIDATES = 40;
const MIN_STARS = 50;
const CREATED_WITHIN_DAYS = 30;

export interface RepoCandidate {
  fullName: string;
  url: string;
  description: string;
  stars: number;
  topics: string[];
}

export interface OwnerTool {
  name: string;
  status: string;
}

/** One search query per topic: created in the last 30 days, at least 50 stars. */
export function searchQueries(now: Date): string[] {
  const since = new Date(now.getTime() - CREATED_WITHIN_DAYS * 86_400_000).toISOString().slice(0, 10);
  return GITHUB_TOPICS.map((topic) => `topic:${topic} created:>${since} stars:>=${MIN_STARS}`);
}

const searchResponseSchema = z.object({
  items: z.array(
    z.object({
      full_name: z.string(),
      html_url: z.string().url(),
      description: z.string().nullable(),
      stargazers_count: z.number(),
      topics: z.array(z.string()).optional(),
      fork: z.boolean().optional(),
      archived: z.boolean().optional(),
    }),
  ),
});

export function parseSearchResponse(body: unknown): RepoCandidate[] {
  return searchResponseSchema
    .parse(body)
    .items.filter((repo) => !repo.fork && !repo.archived && repo.html_url.startsWith("https://github.com/"))
    .map((repo) => ({
      fullName: repo.full_name,
      url: repo.html_url,
      description: (repo.description ?? "").slice(0, 300),
      stars: repo.stargazers_count,
      topics: (repo.topics ?? []).slice(0, 10),
    }));
}

/** Merges the per-topic results, drops repos already in the collection, keeps the most-starred. */
export function mergeCandidates(lists: RepoCandidate[][], isKnown: (url: string) => boolean): RepoCandidate[] {
  const byName = new Map<string, RepoCandidate>();
  for (const repo of lists.flat()) {
    const key = repo.fullName.toLowerCase();
    if (!byName.has(key) && !isKnown(repo.url)) byName.set(key, repo);
  }
  return [...byName.values()].sort((a, b) => b.stars - a.stars).slice(0, MAX_CANDIDATES);
}

export const pickSchema = z.object({
  picks: z
    .array(
      z.object({
        full_name: z.string().trim().min(1).max(200),
        reason: z.string().trim().min(1).max(200),
      }),
    )
    .max(MAX_PICKS),
});

export type PickOutput = z.infer<typeof pickSchema>;

export const pickInstructions = `你在幫 Shun 挑本週值得看的 GitHub 新工具。Shun 是網路工程師，寫程式是興趣，主要用 Claude Code 做工具和自動化；他要少而精，不要湊數。
從 candidates 挑最多 ${MAX_PICKS} 個：對他實際有用、能直接拿來用的（Claude Code skill、MCP server、AI agent 工具、自動化工具）。
不要挑：跟 owner_tools 裡已有的工具功能重疊的、owner_tools 標成 not_needed 或 tried_bad 的同類工具、純論文或教學清單、只是框架範例或玩具。
寧可少挑，沒有好的就回空陣列。full_name 必須照抄 candidates 裡的值。
reason 用繁體中文一句話（40 字內）說為什麼適合 Shun，只根據 candidates 給的描述，不要編造功能。`;

export function pickInput(candidates: RepoCandidate[], ownerTools: OwnerTool[]): string {
  return JSON.stringify({
    candidates: candidates.map(({ fullName, description, stars, topics }) => ({ full_name: fullName, description, stars, topics })),
    owner_tools: ownerTools.slice(0, 200),
  });
}

/** Keeps only picks that name a real candidate, once each, at most five. */
export function resolvePicks(output: PickOutput, candidates: RepoCandidate[]): Array<{ repo: RepoCandidate; reason: string }> {
  const byName = new Map(candidates.map((repo) => [repo.fullName.toLowerCase(), repo]));
  const seen = new Set<string>();
  const picks: Array<{ repo: RepoCandidate; reason: string }> = [];
  for (const pick of output.picks) {
    const key = pick.full_name.toLowerCase();
    const repo = byName.get(key);
    if (!repo || seen.has(key)) continue;
    seen.add(key);
    picks.push({ repo, reason: pick.reason });
    if (picks.length === MAX_PICKS) break;
  }
  return picks;
}

/** The card's note: shown on the card and given to the collect summarizer as context. */
export function pickNote(reason: string): string {
  return `GitHub 本週推薦：${reason}`;
}
