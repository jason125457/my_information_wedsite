import { z } from "zod";

import { MAX_RAW_TEXT_CHARS, itemIdSchema } from "@/lib/library/reader";
import type { LibraryStatus } from "@/lib/library/taxonomy";

/**
 * "Paste text" for cards the job could not read (needs_content) or that wait
 * for the render reader (needs_render). The text goes to raw_text and the item
 * to needs_render, the state the collect job summarizes from raw_text.
 * Attempts restart at 0: an item the reader gave up on has attempts = 3, and
 * collect only loads items below the limit.
 */

export const pasteableStatuses: readonly LibraryStatus[] = ["needs_content", "needs_render"];

export const pastedTextSchema = z.string().trim().min(1).max(MAX_RAW_TEXT_CHARS);

export interface PasteStore {
  /** Updates the owner's item only while it is in a pasteable status; returns whether it did. */
  savePastedText(itemId: string, profileId: string, text: string, now: Date): Promise<boolean>;
}

export type PasteResult = { ok: true } | { ok: false; message: string };

export async function pasteLibraryText(
  store: PasteStore,
  input: { itemId: unknown; text: unknown; profileId: string },
  now = new Date(),
): Promise<PasteResult> {
  const id = itemIdSchema.safeParse(input.itemId);
  if (!id.success) return { ok: false, message: "無效的項目。" };
  const text = pastedTextSchema.safeParse(input.text);
  if (!text.success) {
    return { ok: false, message: `請貼上 1～${MAX_RAW_TEXT_CHARS.toLocaleString("en-US")} 字的內容。` };
  }
  const saved = await store.savePastedText(id.data, input.profileId, text.data, now);
  return saved ? { ok: true } : { ok: false, message: "這張卡片已整理好或不存在，無法補內容。" };
}
