import { GeminiDailyQuotaError } from "@/lib/ai/provider";
import type { CollectionSummary, CollectionSummaryInput } from "@/lib/library/ai";
import type { PageFetchResult } from "@/lib/library/safe-fetch";
import type { LibraryPlatform, LibraryStatus } from "@/lib/library/taxonomy";
import { looksGarbled, rareCjkStats } from "@/lib/pipeline/garbled";

/**
 * The `collect` job: reads queued collection-library links and summarizes
 * them in one Gemini batch. Store and network access are injected so the state
 * machine is testable:
 *
 *   queued ──fetch ok──▶ summarize ──valid──▶ ready
 *     │                     └─invalid/error─▶ attempts + 1 (stays queued; failed at 3)
 *     ├─404/410 or blocked─▶ dead
 *     └─unreadable─────────▶ needs_content
 *   needs_render + raw_text (from the future render reader) ──▶ summarize
 *
 * Idempotent: ready items are never loaded again, and a re-run only picks up
 * what is still queued. Only one collect run is active at a time (its own
 * GitHub Actions concurrency group).
 */

export const MAX_ATTEMPTS = 3;
export const BATCH_SIZE = 8;
export const RAW_TEXT_TTL_MS = 24 * 60 * 60 * 1000;

export interface PendingItem {
  id: string;
  url: string;
  platform: LibraryPlatform;
  status: LibraryStatus;
  attempts: number;
  user_note: string | null;
  raw_text: string | null;
  /** Already stored values (from the render reader); kept unless the page gives new ones. */
  author: string | null;
  posted_at: string | null;
}

export interface ItemPatch {
  status?: LibraryStatus;
  status_reason?: string | null;
  attempts?: number;
  title?: string | null;
  summary?: string | null;
  key_points?: string[];
  comment_highlights?: string[];
  why_saved?: string | null;
  topic?: string | null;
  format?: string | null;
  tags?: string[];
  is_tool?: boolean;
  tool_name?: string | null;
  author?: string | null;
  posted_at?: string | null;
  processed_at?: string | null;
  raw_text?: null;
  raw_text_received_at?: null;
}

export interface CollectStore {
  /** Clears transient page text received before `before`; returns how many rows changed. */
  expireRawText(before: Date): Promise<number>;
  /** Marks queued items that reached the attempt limit as failed; returns how many. */
  failExhausted(maxAttempts: number): Promise<number>;
  loadPending(limit: number, maxAttempts: number): Promise<PendingItem[]>;
  update(id: string, patch: ItemPatch): Promise<void>;
  startJob(): Promise<string>;
  finishJob(id: string, result: CollectJobResult): Promise<void>;
}

export interface CollectSummarizer {
  summarizeMany(inputs: CollectionSummaryInput[]): Promise<Array<CollectionSummary | null>>;
}

export interface CollectJobResult {
  status: "succeeded" | "partial" | "failed";
  ready: number;
  needsContent: number;
  dead: number;
  retried: number;
  failed: number;
  expiredRawText: number;
  error: string | null;
}

export type CollectOutcome = { idle: true } | ({ idle: false; jobId: string } & CollectJobResult);

export interface CollectDependencies {
  store: CollectStore;
  summarizer: CollectSummarizer;
  /** Reads a queued link; X posts go through oEmbed, everything else as a web page. */
  fetchPage: (url: string, platform: LibraryPlatform) => Promise<PageFetchResult>;
  now?: Date;
  batchSize?: number;
}

interface PreparedItem {
  item: PendingItem;
  input: CollectionSummaryInput;
  metadataOnly: boolean;
  author: string | null;
  postedAt: string | null;
}

export async function runCollect(deps: CollectDependencies): Promise<CollectOutcome> {
  const { store } = deps;
  const now = deps.now ?? new Date();
  const expiredRawText = await store.expireRawText(new Date(now.getTime() - RAW_TEXT_TTL_MS));
  const failed = await store.failExhausted(MAX_ATTEMPTS);
  const pending = await store.loadPending(deps.batchSize ?? BATCH_SIZE, MAX_ATTEMPTS);

  // Nothing to do: skip the job_runs row so idle runs do not crowd job history.
  if (pending.length === 0 && expiredRawText === 0 && failed === 0) return { idle: true };

  const jobId = await store.startJob();
  const result: CollectJobResult = {
    status: "succeeded",
    ready: 0,
    needsContent: 0,
    dead: 0,
    retried: 0,
    failed,
    expiredRawText,
    error: null,
  };

  try {
    const prepared: PreparedItem[] = [];
    for (const item of pending) {
      const outcome = await prepare(item, deps.fetchPage);
      if ("status" in outcome) {
        await store.update(item.id, { ...outcome, processed_at: now.toISOString() });
        if (outcome.status === "dead") result.dead += 1;
        else result.needsContent += 1;
      } else {
        prepared.push(outcome);
      }
    }

    if (prepared.length > 0) {
      let summaries: Array<CollectionSummary | null>;
      try {
        summaries = await deps.summarizer.summarizeMany(prepared.map((entry) => entry.input));
      } catch (error) {
        if (error instanceof GeminiDailyQuotaError) {
          // Not the items' fault: leave them queued without spending an attempt.
          result.status = "partial";
          result.error = error.message;
          await store.finishJob(jobId, result);
          return { idle: false, jobId, ...result };
        }
        for (const entry of prepared) await retryLater(store, entry.item, "summary_error");
        result.retried += prepared.length;
        throw error;
      }

      // A garbled answer spoils the whole batch, and most of its cards show no
      // rare character, so one doubtful card sends every first attempt back.
      const doubtfulBatch = summaries.some((summary) => summary && looksDoubtful(summary));
      for (const [index, entry] of prepared.entries()) {
        const summary = summaries[index];
        if (!summary || !isUsableSummary(summary) || (doubtfulBatch && entry.item.attempts === 0)) {
          await retryLater(store, entry.item, summary ? "invalid_summary" : "missing_summary");
          result.retried += 1;
          continue;
        }
        await store.update(entry.item.id, {
          status: "ready",
          status_reason: entry.metadataOnly ? "metadata_only" : null,
          title: summary.title,
          summary: summary.summary,
          key_points: summary.key_points,
          // An X post read through oEmbed carries no replies, so any highlight would be invented.
          comment_highlights: entry.item.platform === "x" && !entry.item.raw_text ? [] : summary.comment_highlights,
          why_saved: summary.why_saved,
          topic: summary.topic,
          format: summary.format,
          tags: summary.tags,
          ...toolFields(summary),
          author: entry.author ?? entry.item.author,
          posted_at: entry.postedAt ?? entry.item.posted_at,
          processed_at: now.toISOString(),
          raw_text: null,
          raw_text_received_at: null,
        });
        result.ready += 1;
      }
    }

    if (result.retried > 0) result.status = "partial";
  } catch (error) {
    result.status = result.ready > 0 ? "partial" : "failed";
    result.error = error instanceof Error ? error.message : String(error);
  }

  await store.finishJob(jobId, result);
  return { idle: false, jobId, ...result };
}

async function prepare(
  item: PendingItem,
  fetchPage: CollectDependencies["fetchPage"],
): Promise<PreparedItem | ItemPatch & { status: LibraryStatus }> {
  const base = {
    url: item.url,
    platform: item.platform,
    userNote: item.user_note,
    commentsText: null,
  };

  // Text delivered by the render reader or pasted by the owner.
  if (item.raw_text) {
    return {
      item,
      input: { ...base, pageTitle: null, pageDescription: null, siteName: null, text: item.raw_text },
      metadataOnly: false,
      author: null,
      postedAt: null,
    };
  }

  if (item.status !== "queued") return { status: item.status, status_reason: "no_content" };

  const fetched = await fetchPage(item.url, item.platform);
  if (!fetched.ok) {
    if (fetched.reason === "not_found") return { status: "dead", status_reason: "not_found" };
    if (fetched.reason === "blocked_host") return { status: "dead", status_reason: "blocked_host" };
    // x_unreadable: protected, suspended, not a single post, or no text; the owner may paste it.
    return { status: "needs_content", status_reason: fetched.reason };
  }

  const { page } = fetched;
  if (!page.text && !page.title && !page.description) {
    return { status: "needs_content", status_reason: "no_readable_text" };
  }
  return {
    item,
    input: {
      ...base,
      pageTitle: page.title,
      pageDescription: page.description,
      siteName: page.siteName,
      text: page.text,
    },
    metadataOnly: !page.text,
    author: page.author,
    postedAt: page.publishedAt,
  };
}

async function retryLater(store: CollectStore, item: PendingItem, reason: string) {
  const attempts = item.attempts + 1;
  await store.update(item.id, {
    attempts,
    status: attempts >= MAX_ATTEMPTS ? "failed" : item.status,
    status_reason: reason,
  });
}

/** Rejects titles without Chinese and text that looks mis-decoded; those are retried. */
export function isUsableSummary(summary: CollectionSummary): boolean {
  if (!/[㐀-鿿]/.test(summary.title)) return false;
  return !looksGarbled(summary.title, `${summary.summary}${summary.why_saved}`);
}

/**
 * Stricter than isUsableSummary: two rare characters anywhere in the card. It
 * only costs a first attempt one retry, so a card that really uses rare
 * characters still gets through.
 */
export function looksDoubtful(summary: CollectionSummary): boolean {
  return rareCjkStats([summary.title, summary.summary, summary.why_saved, ...summary.key_points].join("")).rare >= 2;
}

/** A tool without a name is not usable in the tool list, so it counts as not a tool. */
export function toolFields(answer: { is_tool: boolean; tool_name: string }) {
  const name = answer.is_tool ? answer.tool_name.trim() : "";
  return { is_tool: name.length > 0, tool_name: name || null };
}
