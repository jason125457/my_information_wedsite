import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  fileURLToPath(new URL("../supabase/migrations/202612040001_collection_library.sql", import.meta.url)),
  "utf8",
).toLowerCase();

describe("collection library migration", () => {
  it("creates the table with RLS enabled", () => {
    expect(migration).toContain("create table public.collection_items");
    expect(migration).toContain("alter table public.collection_items enable row level security");
  });

  it("keeps the library private from anonymous users", () => {
    expect(migration).toContain("revoke all on public.collection_items from anon");
    expect(migration).not.toMatch(/to anon/);
  });

  it("lets the owner change only reading state and their note", () => {
    expect(migration).toContain("grant update (read_at, is_archived, user_note) on public.collection_items to authenticated");
    expect(migration).not.toMatch(/for insert\s+to authenticated/);
    expect(migration).not.toMatch(/for delete\s+to authenticated/);
  });

  it("prevents duplicate shares of the same canonical URL", () => {
    expect(migration).toContain("unique (profile_id, canonical_url)");
  });
});
