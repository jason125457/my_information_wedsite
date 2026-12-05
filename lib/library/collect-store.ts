import type { SupabaseClient } from "@supabase/supabase-js";

import type { CollectStore, PendingItem } from "@/lib/library/collect";
import { renderPlatforms } from "@/lib/library/reader";
import type { Database } from "@/lib/supabase/database.types";

export const COLLECT_JOB_TYPE = "library_collect";

/** Service-role store for the collect job (GitHub Actions only). */
export function createCollectStore(admin: SupabaseClient<Database>): CollectStore {
  return {
    async expireRawText(before) {
      const { data, error } = await admin
        .from("collection_items")
        .update({ raw_text: null, raw_text_received_at: null })
        .lt("raw_text_received_at", before.toISOString())
        .select("id");
      if (error) throw new Error(`Unable to expire page text: ${error.message}`);
      // Pasted text that expired before it was summarized: a page the reader
      // cannot open goes back to needs_content so the owner can paste again.
      const { error: resetError } = await admin
        .from("collection_items")
        .update({ status: "needs_content", status_reason: "pasted_text_expired" })
        .eq("status", "needs_render")
        .is("raw_text", null)
        .not("platform", "in", `(${renderPlatforms.join(",")})`);
      if (resetError) throw new Error(`Unable to reset expired items: ${resetError.message}`);
      return data?.length ?? 0;
    },

    async failExhausted(maxAttempts) {
      const { data, error } = await admin
        .from("collection_items")
        .update({ status: "failed", status_reason: "max_attempts" })
        .eq("status", "queued")
        .gte("attempts", maxAttempts)
        .select("id");
      if (error) throw new Error(`Unable to mark exhausted items: ${error.message}`);
      return data?.length ?? 0;
    },

    async loadPending(limit, maxAttempts) {
      const { data, error } = await admin
        .from("collection_items")
        .select("id,url,platform,status,attempts,user_note,raw_text,author,posted_at")
        .or("status.eq.queued,and(status.eq.needs_render,raw_text.not.is.null)")
        .lt("attempts", maxAttempts)
        .order("created_at", { ascending: true })
        .limit(limit);
      if (error) throw new Error(`Unable to load queued items: ${error.message}`);
      return (data ?? []) as PendingItem[];
    },

    async update(id, patch) {
      const { error } = await admin.from("collection_items").update(patch).eq("id", id);
      if (error) throw new Error(`Unable to update item ${id}: ${error.message}`);
    },

    async startJob() {
      const { data, error } = await admin
        .from("job_runs")
        .insert({ job_type: COLLECT_JOB_TYPE, status: "running" })
        .select("id")
        .single();
      if (error) throw new Error(`Unable to start the collect job: ${error.message}`);
      return data.id;
    },

    async finishJob(id, result) {
      const { error } = await admin
        .from("job_runs")
        .update({
          status: result.status,
          finished_at: new Date().toISOString(),
          items_processed: result.ready,
          error_message: result.error,
          metadata: {
            ready: result.ready,
            needsContent: result.needsContent,
            dead: result.dead,
            retried: result.retried,
            failed: result.failed,
            expiredRawText: result.expiredRawText,
          },
        })
        .eq("id", id);
      if (error) console.error(`Unable to finish the collect job: ${error.message}`);
    },
  };
}
