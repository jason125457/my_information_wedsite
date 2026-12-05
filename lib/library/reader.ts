import { z } from "zod";

import { bearerToken, tokensMatch } from "@/lib/library/inbox";
import type { LibraryPlatform, LibraryStatus } from "@/lib/library/taxonomy";

/**
 * Logic for the Threads render reader's two endpoints (GET /api/inbox/pending,
 * POST /api/inbox/:id/content), free of Next.js and Supabase for testing.
 * The reader authenticates with READER_TOKEN, a secret separate from the
 * Shortcut's INBOX_TOKEN, and only ever sees an item's id and URL.
 */

export const MAX_RENDER_ATTEMPTS = 3;
export const MAX_CONTENT_BODY_BYTES = 40_960;
export const MAX_RAW_TEXT_CHARS = 20_000;

/** Platforms the reader opens (its own allow-list matches this). */
export const renderPlatforms: readonly LibraryPlatform[] = ["threads", "facebook", "instagram"];

export type ReaderAuthResult = "ok" | "not_configured" | "unauthorized";

/**
 * 503 when READER_TOKEN is missing or equal to INBOX_TOKEN (the two must stay
 * separate secrets, so a leaked Shortcut token cannot act as the reader).
 */
export async function authorizeReader(
  authorization: string | null,
  environment: { READER_TOKEN?: string; INBOX_TOKEN?: string },
): Promise<ReaderAuthResult> {
  const expected = environment.READER_TOKEN;
  if (!expected || expected === environment.INBOX_TOKEN) return "not_configured";
  return (await tokensMatch(bearerToken(authorization), expected)) ? "ok" : "unauthorized";
}

export function parsePendingLimit(value: string | null): number {
  const parsed = Number(value);
  if (!value || !Number.isInteger(parsed) || parsed < 1) return 5;
  return Math.min(parsed, 10);
}

export const itemIdSchema = z.string().uuid();

const datePattern = /^(\d{4})-(\d{2})-(\d{2})$/;

export const contentBodySchema = z.object({
  outcome: z.enum(["ok", "login_wall", "not_found", "error"]),
  reason: z.string().regex(/^[a-z_]{1,64}$/).optional().nullable(),
  text: z.string().max(MAX_RAW_TEXT_CHARS).optional().nullable(),
  author: z.string().trim().max(120).optional().nullable(),
  posted_at: z.string().regex(datePattern).optional().nullable(),
});

export type ContentBody = z.infer<typeof contentBodySchema>;

/** "2026-09-14" → the start of that day in Asia/Taipei, as an ISO instant; null when not a real date. */
export function taipeiDateToIso(value: string | null | undefined): string | null {
  const match = value?.match(datePattern);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const utc = new Date(Date.UTC(year, month - 1, day));
  if (utc.getUTCFullYear() !== year || utc.getUTCMonth() !== month - 1 || utc.getUTCDate() !== day) return null;
  return new Date(utc.getTime() - 8 * 60 * 60 * 1000).toISOString();
}

export interface ReaderItem {
  id: string;
  status: LibraryStatus;
  attempts: number;
  raw_text: string | null;
  author: string | null;
  posted_at: string | null;
}

export interface ReaderPatch {
  status?: LibraryStatus;
  status_reason?: string | null;
  attempts?: number;
  raw_text?: string;
  raw_text_received_at?: string;
  author?: string;
  posted_at?: string;
  processed_at?: string;
}

/** Only rows matching every condition are updated; returns whether one was. */
export interface ReaderUpdateCondition {
  status: "needs_render";
  rawTextIsNull?: boolean;
  attempts?: number;
}

export interface ReaderStore {
  listPending(limit: number): Promise<Array<{ id: string; url: string }>>;
  getItem(id: string): Promise<ReaderItem | null>;
  updateIf(id: string, condition: ReaderUpdateCondition, patch: ReaderPatch): Promise<boolean>;
}

export type ContentResult =
  | { kind: "invalid"; reason: string }
  | { kind: "ignored" }
  | { kind: "updated"; outcome: ContentBody["outcome"]; queuedForSummary: boolean };

/**
 * Applies the reader's result to one item. Only items still in needs_render
 * change; anything else (ready, dead, missing, or text already received) is
 * ignored, so a resent result is a no-op. The exception is `error`, which
 * counts one attempt per report by design.
 */
export async function applyReaderContent(
  store: ReaderStore,
  id: string,
  input: unknown,
  now = new Date(),
): Promise<ContentResult> {
  if (!itemIdSchema.safeParse(id).success) return { kind: "invalid", reason: "id" };
  const parsed = contentBodySchema.safeParse(input);
  if (!parsed.success) return { kind: "invalid", reason: "body" };
  const body = parsed.data;
  const text = body.text?.trim() ?? "";
  if (body.outcome === "ok" && !text) return { kind: "invalid", reason: "text" };

  const item = await store.getItem(id);
  if (!item || item.status !== "needs_render") return { kind: "ignored" };
  const nowIso = now.toISOString();

  switch (body.outcome) {
    case "ok": {
      if (item.raw_text) return { kind: "ignored" };
      const patch: ReaderPatch = { raw_text: text, raw_text_received_at: nowIso, status_reason: null };
      const author = body.author?.trim();
      const postedAt = taipeiDateToIso(body.posted_at);
      if (author && !item.author) patch.author = author;
      if (postedAt && !item.posted_at) patch.posted_at = postedAt;
      const updated = await store.updateIf(id, { status: "needs_render", rawTextIsNull: true }, patch);
      return updated ? { kind: "updated", outcome: "ok", queuedForSummary: true } : { kind: "ignored" };
    }
    case "not_found": {
      const updated = await store.updateIf(id, { status: "needs_render" }, {
        status: "dead",
        status_reason: "not_found",
        processed_at: nowIso,
      });
      return updated ? { kind: "updated", outcome: "not_found", queuedForSummary: false } : { kind: "ignored" };
    }
    case "login_wall": {
      const updated = await store.updateIf(id, { status: "needs_render" }, {
        status: "needs_content",
        status_reason: "login_wall",
      });
      return updated ? { kind: "updated", outcome: "login_wall", queuedForSummary: false } : { kind: "ignored" };
    }
    case "error": {
      const attempts = item.attempts + 1;
      const patch: ReaderPatch = attempts >= MAX_RENDER_ATTEMPTS
        ? { attempts, status: "needs_content", status_reason: "render_failed" }
        : { attempts, status_reason: body.reason ?? "render_error" };
      const updated = await store.updateIf(id, { status: "needs_render", attempts: item.attempts }, patch);
      return updated ? { kind: "updated", outcome: "error", queuedForSummary: false } : { kind: "ignored" };
    }
  }
}
