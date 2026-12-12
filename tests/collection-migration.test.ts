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

  it("lets the owner set tool fields, with a closed status list", () => {
    const tools = readFileSync(
      fileURLToPath(new URL("../supabase/migrations/202612070001_collection_tool_status.sql", import.meta.url)),
      "utf8",
    ).toLowerCase();
    expect(tools).toContain("grant update (is_tool, tool_name, tool_status) on public.collection_items to authenticated");
    expect(tools).toContain("tool_status in ('unseen', 'want_to_try', 'installed', 'not_needed', 'tried_bad')");
    const research = readFileSync(
      fileURLToPath(new URL("../supabase/migrations/202612110001_tool_research.sql", import.meta.url)),
      "utf8",
    );
    expect(research).toContain("tool_status in ('unseen', 'want_to_try', 'to_install', 'installed', 'not_needed', 'tried_bad')");
    expect(tools).not.toMatch(/to anon/);
  });

  it("allows GitHub weekly picks as a card source", () => {
    const github = readFileSync(
      fileURLToPath(new URL("../supabase/migrations/202612120001_github_weekly_source.sql", import.meta.url)),
      "utf8",
    );
    expect(github).toContain("source in ('shortcut', 'muse', 'import', 'rss', 'manual', 'github')");
  });

  it("prevents duplicate shares of the same canonical URL", () => {
    expect(migration).toContain("unique (profile_id, canonical_url)");
  });
});
