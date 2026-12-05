"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isAllowedEmail } from "@/lib/auth/authorization";
import { createClient } from "@/lib/supabase/server";

export interface LibraryActionResult {
  ok: boolean;
  message?: string;
}

const idSchema = z.string().uuid();

/** Marks an item read when its original is opened. */
export async function markLibraryItemRead(itemId: string): Promise<LibraryActionResult> {
  return updateItem(itemId, { read_at: new Date().toISOString() });
}

export async function setLibraryItemArchived(itemId: string, isArchived: boolean): Promise<LibraryActionResult> {
  const parsed = z.boolean().safeParse(isArchived);
  if (!parsed.success) return { ok: false, message: "無效的狀態。" };
  return updateItem(itemId, { is_archived: parsed.data });
}

/**
 * Uses the owner's session: RLS and the column grant (read_at, is_archived,
 * user_note) decide what may change, so AI fields cannot be edited here.
 */
async function updateItem(
  itemId: string,
  patch: { read_at?: string; is_archived?: boolean },
): Promise<LibraryActionResult> {
  const parsedId = idSchema.safeParse(itemId);
  if (!parsedId.success) return { ok: false, message: "無效的項目。" };

  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return { ok: false, message: "登入已過期，請重新登入。" };

  const { error } = await supabase.from("collection_items").update(patch).eq("id", parsedId.data);
  if (error) {
    console.error("Library update failed", { code: error.code });
    return { ok: false, message: "無法儲存，請再試一次。" };
  }
  revalidatePath("/library");
  return { ok: true };
}
