"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { isAllowedEmail } from "@/lib/auth/authorization";
import { requestCollectInBackground } from "@/lib/library/dispatch";
import { pasteLibraryText } from "@/lib/library/paste";
import { toolStatuses } from "@/lib/library/taxonomy";
import { createPasteStore } from "@/lib/library/paste-store";
import { createAdminClient } from "@/lib/supabase/admin";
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

export async function setLibraryToolStatus(itemId: string, toolStatus: string): Promise<LibraryActionResult> {
  const parsed = z.enum(toolStatuses).safeParse(toolStatus);
  if (!parsed.success) return { ok: false, message: "無效的狀態。" };
  const result = await updateItem(itemId, { tool_status: parsed.data });
  // 要裝 reaches ai-brain now instead of at the next scheduled collect, so "裝要裝的工具" sees it.
  if (result.ok && parsed.data === "to_install") requestCollectInBackground();
  return result;
}

/** The owner correcting the AI: this card is not a tool after all. */
export async function unmarkLibraryTool(itemId: string): Promise<LibraryActionResult> {
  return updateItem(itemId, { is_tool: false });
}

/**
 * Text the owner pastes for a card the job could not read. Written with the
 * service role (raw_text and status are not granted to authenticated), only
 * after checking the session and ALLOWED_EMAIL, then summarized by collect.
 */
export async function submitLibraryText(itemId: string, text: string): Promise<LibraryActionResult> {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user || !isAllowedEmail(data.user.email)) return { ok: false, message: "登入已過期，請重新登入。" };

  try {
    const result = await pasteLibraryText(createPasteStore(createAdminClient()), {
      itemId,
      text,
      profileId: data.user.id,
    });
    if (!result.ok) return result;
  } catch (error) {
    console.error("Library paste failed", { error: error instanceof Error ? error.message : String(error) });
    return { ok: false, message: "無法儲存，請再試一次。" };
  }

  requestCollectInBackground();
  revalidatePath("/library");
  revalidatePath("/tools");
  revalidatePath("/");
  return { ok: true };
}

/**
 * Uses the owner's session: RLS and the column grant (read_at, is_archived,
 * user_note, is_tool, tool_name, tool_status) decide what may change, so AI fields cannot be edited here.
 */
async function updateItem(
  itemId: string,
  patch: { read_at?: string; is_archived?: boolean; is_tool?: boolean; tool_status?: (typeof toolStatuses)[number] },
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
  revalidatePath("/tools");
  revalidatePath("/");
  return { ok: true };
}
