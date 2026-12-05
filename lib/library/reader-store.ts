import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { MAX_RENDER_ATTEMPTS, renderPlatforms, type ReaderStore } from "@/lib/library/reader";
import type { Database } from "@/lib/supabase/database.types";

/**
 * Service-role access for the reader endpoints. Every write names its
 * columns and a status condition, so the reader can never touch AI fields,
 * notes or rows that already moved on.
 */
export function createReaderStore(admin: SupabaseClient<Database>): ReaderStore {
  return {
    async listPending(limit) {
      const { data, error } = await admin
        .from("collection_items")
        .select("id,url")
        .eq("status", "needs_render")
        .is("raw_text", null)
        .lt("attempts", MAX_RENDER_ATTEMPTS)
        .in("platform", [...renderPlatforms])
        .order("created_at", { ascending: true })
        .limit(limit);
      if (error) throw new Error(`Unable to list pending items: ${error.message}`);
      return (data ?? []).map((row) => ({ id: row.id, url: row.url }));
    },

    async getItem(id) {
      const { data, error } = await admin
        .from("collection_items")
        .select("id,status,attempts,raw_text,author,posted_at")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error(`Unable to load item: ${error.message}`);
      return data;
    },

    async updateIf(id, condition, patch) {
      let query = admin.from("collection_items").update(patch).eq("id", id).eq("status", condition.status);
      if (condition.rawTextIsNull) query = query.is("raw_text", null);
      if (condition.attempts !== undefined) query = query.eq("attempts", condition.attempts);
      const { data, error } = await query.select("id");
      if (error) throw new Error(`Unable to update item: ${error.message}`);
      return (data?.length ?? 0) > 0;
    },
  };
}
