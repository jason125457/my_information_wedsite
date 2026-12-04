import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";

import { normalizeEmail } from "@/lib/auth/authorization";
import type { InboxStore } from "@/lib/library/inbox";
import type { Database } from "@/lib/supabase/database.types";

type AdminClient = SupabaseClient<Database>;

/** The single owner's profile id, found by ALLOWED_EMAIL (the inbox has no login session). */
export async function findOwnerProfileId(admin: AdminClient, allowedEmail: string | undefined): Promise<string | null> {
  if (!allowedEmail) return null;
  const { data, error } = await admin.from("profiles").select("id").eq("email", normalizeEmail(allowedEmail)).maybeSingle();
  if (error) throw new Error(`Unable to load the owner profile: ${error.message}`);
  return data?.id ?? null;
}

export function createInboxStore(admin: AdminClient): InboxStore {
  return {
    async findByCanonicalUrl(profileId, canonicalUrl) {
      const { data, error } = await admin
        .from("collection_items")
        .select("id,status")
        .eq("profile_id", profileId)
        .eq("canonical_url", canonicalUrl)
        .maybeSingle();
      if (error) throw new Error(`Unable to look up the collection: ${error.message}`);
      return data;
    },

    async countCreatedSince(profileId, since) {
      const { count, error } = await admin
        .from("collection_items")
        .select("id", { count: "exact", head: true })
        .eq("profile_id", profileId)
        .gte("created_at", since.toISOString());
      if (error) throw new Error(`Unable to count today's items: ${error.message}`);
      return count ?? 0;
    },

    async insert(item) {
      const { data, error } = await admin.from("collection_items").insert(item).select("id,status").single();
      if (error?.code === "23505") return null;
      if (error) throw new Error(`Unable to save the link: ${error.message}`);
      return data;
    },
  };
}
