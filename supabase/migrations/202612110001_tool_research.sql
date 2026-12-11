-- Redesign phase 3 (ai-brain projects/feed-redesign.md): the Librarian's tool
-- research comes back to the tool cards, and tools get a 要裝 status.

-- New status 要裝 (to_install): researched, the owner wants it installed.
alter table public.collection_items drop constraint collection_items_tool_status_check;
alter table public.collection_items add constraint collection_items_tool_status_check check (
  tool_status in ('unseen', 'want_to_try', 'to_install', 'installed', 'not_needed', 'tried_bad')
);

-- Research notes from ai-brain library/research/, one per tool card, copied by
-- the `collect` job (scripts/sync-notes.ts). ai-brain is the source of truth:
-- every row is rewritten and research ai-brain no longer has is deleted.
create table public.tool_research (
  item_id uuid primary key references public.collection_items (id) on delete cascade,
  -- File name inside library/research/, without .md.
  slug text not null check (slug ~ '^[a-z0-9-]+$'),
  title text not null,
  -- The note's 適不適合 Shun line, shown on the tool card.
  verdict text,
  -- The note's top-level fields in order: [{"heading": "...", "body": "markdown"}].
  sections jsonb not null default '[]'::jsonb,
  synced_at timestamptz not null default now()
);

alter table public.tool_research enable row level security;

revoke all on public.tool_research from anon;
revoke all on public.tool_research from authenticated;

-- Read-only for the owner; only the sync job (service_role) writes.
grant select on public.tool_research to authenticated;
grant all on public.tool_research to service_role;

create policy "tool_research_select_owner"
  on public.tool_research for select to authenticated
  using ((select public.is_current_profile()));
