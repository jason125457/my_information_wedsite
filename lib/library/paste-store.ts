import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { pasteableStatuses, type PasteStore } from "@/lib/library/paste";
import type { Database } from "@/lib/supabase/database.types";

/** Service role: authenticated users may not write raw_text or status directly (column grant). */
export function createPasteStore(admin: SupabaseClient<Database>): PasteStore {
  return {
    async savePastedText(itemId, profileId, text, now) {
      const { data, error } = await admin
        .from("collection_items")
        .update({
          raw_text: text,
          raw_text_received_at: now.toISOString(),
          status: "needs_render",
          status_reason: "pasted_text",
          attempts: 0,
        })
        .eq("id", itemId)
        .eq("profile_id", profileId)
        .in("status", [...pasteableStatuses])
        .select("id");
      if (error) throw new Error(`Unable to save pasted text: ${error.message}`);
      return (data?.length ?? 0) > 0;
    },
  };
}
