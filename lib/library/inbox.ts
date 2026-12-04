import { z } from "zod";

import { initialStatus, initialStatusReason, parseSharedUrl } from "@/lib/library/url";
import type { LibraryPlatform, LibraryStatus } from "@/lib/library/taxonomy";

/**
 * POST /api/inbox logic, kept free of Next.js and Supabase so it can be
 * tested. The route handler supplies a store backed by the service role.
 */

export const DEFAULT_DAILY_LIMIT = 60;

export const inboxRequestSchema = z.object({
  url: z.string().trim().min(1).max(4_096),
  note: z.string().trim().max(1_000).optional().nullable(),
});

export interface InboxItem {
  id: string;
  status: LibraryStatus;
}

export interface NewInboxItem {
  profile_id: string;
  url: string;
  canonical_url: string;
  platform: LibraryPlatform;
  status: LibraryStatus;
  status_reason: string | null;
  user_note: string | null;
  source: "shortcut";
}

export interface InboxStore {
  findByCanonicalUrl(profileId: string, canonicalUrl: string): Promise<InboxItem | null>;
  countCreatedSince(profileId: string, since: Date): Promise<number>;
  /** Returns null when the unique (profile_id, canonical_url) key already exists. */
  insert(item: NewInboxItem): Promise<InboxItem | null>;
}

export type InboxResult =
  | { kind: "created"; item: InboxItem }
  | { kind: "duplicate"; item: InboxItem }
  | { kind: "invalid"; reason: string }
  | { kind: "limit" };

export async function addToInbox(
  input: unknown,
  context: { store: InboxStore; profileId: string; dailyLimit: number; now?: Date },
): Promise<InboxResult> {
  const parsed = inboxRequestSchema.safeParse(input);
  if (!parsed.success) return { kind: "invalid", reason: "body" };
  const shared = parseSharedUrl(parsed.data.url);
  if (!shared.ok) return { kind: "invalid", reason: shared.reason };

  const { store, profileId } = context;
  const existing = await store.findByCanonicalUrl(profileId, shared.canonicalUrl);
  if (existing) return { kind: "duplicate", item: existing };

  const created = await store.countCreatedSince(profileId, startOfTaipeiDay(context.now ?? new Date()));
  if (created >= context.dailyLimit) return { kind: "limit" };

  const item = await store.insert({
    profile_id: profileId,
    url: shared.url,
    canonical_url: shared.canonicalUrl,
    platform: shared.platform,
    status: initialStatus(shared.platform),
    status_reason: initialStatusReason(shared.platform),
    user_note: parsed.data.note || null,
    source: "shortcut",
  });
  if (item) return { kind: "created", item };

  // Lost a race with a concurrent share of the same link.
  const raced = await store.findByCanonicalUrl(profileId, shared.canonicalUrl);
  if (raced) return { kind: "duplicate", item: raced };
  throw new Error("Inbox insert conflicted but no existing item was found.");
}

/** Midnight in Asia/Taipei (UTC+8, no daylight saving) as a UTC instant. */
export function startOfTaipeiDay(now: Date): Date {
  const offsetMs = 8 * 60 * 60 * 1000;
  const taipei = new Date(now.getTime() + offsetMs);
  return new Date(Date.UTC(taipei.getUTCFullYear(), taipei.getUTCMonth(), taipei.getUTCDate()) - offsetMs);
}

export function dailyLimitFrom(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 && parsed <= 1_000 ? parsed : DEFAULT_DAILY_LIMIT;
}

/** Parses "Authorization: Bearer <token>". */
export function bearerToken(header: string | null): string | null {
  const match = header?.match(/^Bearer\s+(\S+)\s*$/i);
  return match ? match[1] : null;
}

/**
 * Constant-time token comparison. Both values are hashed first so neither the
 * content nor the length of the secret leaks through timing.
 */
export async function tokensMatch(provided: string | null, expected: string | undefined): Promise<boolean> {
  if (!provided || !expected) return false;
  const encoder = new TextEncoder();
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(provided)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const a = new Uint8Array(left);
  const b = new Uint8Array(right);
  let difference = 0;
  for (let index = 0; index < a.length; index += 1) difference |= a[index] ^ b[index];
  return difference === 0;
}
