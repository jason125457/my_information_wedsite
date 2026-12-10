-- Podcast and reading notes, copied from the private ai-brain repo by the
-- `collect` job (scripts/sync-notes.ts). ai-brain is the source of truth: the
-- job rewrites every row and deletes notes ai-brain no longer has. Private like
-- the collection library: anon gets no grant and no policy.

create table public.brain_notes (
  -- Path inside ai-brain's library/, without .md, e.g. podcasts/2026-12-09-some-episode.
  slug text primary key check (slug ~ '^(podcasts|books)/[a-z0-9-]+$'),
  kind text not null check (kind in ('podcast', 'book')),
  title text not null,
  one_liner text,
  note_date date not null,
  -- The note's ## sections in order: [{"heading": "...", "body": "markdown"}].
  sections jsonb not null default '[]'::jsonb,
  has_review boolean not null default false,
  synced_at timestamptz not null default now()
);

create index brain_notes_date_idx on public.brain_notes (note_date desc);

alter table public.brain_notes enable row level security;

revoke all on public.brain_notes from anon;
revoke all on public.brain_notes from authenticated;

-- Read-only for the owner; only the sync job (service_role) writes.
grant select on public.brain_notes to authenticated;
grant all on public.brain_notes to service_role;

create policy "brain_notes_select_owner"
  on public.brain_notes for select to authenticated
  using ((select public.is_current_profile()));
