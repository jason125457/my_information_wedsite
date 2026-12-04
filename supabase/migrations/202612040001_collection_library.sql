-- Private collection library: links the owner shares from their phone, read
-- and summarized by the `library_collect` job. Unlike the feed tables this one
-- is never public: anon gets no grant and no policy (see ARCHITECTURE.md).

create table public.collection_items (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  url text not null check (char_length(url) <= 2048),
  canonical_url text not null check (char_length(canonical_url) <= 2048),
  platform text not null default 'web' check (
    platform in ('threads', 'facebook', 'instagram', 'youtube', 'github', 'x', 'xhs', 'web', 'other')
  ),
  author text,
  title text,
  summary text,
  key_points text[] not null default '{}',
  -- Paraphrased gist of the visible replies; never nicknames or verbatim quotes.
  comment_highlights text[] not null default '{}',
  why_saved text,
  topic text check (
    topic in (
      'ai_productivity', 'investing', 'it_certification', 'psychology_growth',
      'books_film', 'music_guitar', 'travel_food', 'shopping_life'
    )
  ),
  format text check (
    format in (
      'question_thread', 'checklist', 'tutorial', 'recommendation_list',
      'video', 'official_course', 'interactive_tool', 'other'
    )
  ),
  tags text[] not null default '{}',
  status text not null default 'queued' check (
    status in ('queued', 'needs_render', 'needs_content', 'ready', 'dead', 'failed')
  ),
  status_reason text,
  attempts smallint not null default 0 check (attempts between 0 and 10),
  user_note text check (char_length(user_note) <= 4000),
  -- Transient page text for the summarizer (render reader or pasted text).
  -- Cleared after summarizing and by the job when older than 24 hours.
  raw_text text check (char_length(raw_text) <= 20000),
  raw_text_received_at timestamptz,
  source text not null default 'shortcut' check (source in ('shortcut', 'muse', 'import', 'rss', 'manual')),
  posted_at timestamptz,
  like_count integer check (like_count >= 0),
  created_at timestamptz not null default now(),
  processed_at timestamptz,
  read_at timestamptz,
  is_archived boolean not null default false,
  unique (profile_id, canonical_url)
);

create index collection_items_profile_created_idx
  on public.collection_items (profile_id, created_at desc);
create index collection_items_pending_idx
  on public.collection_items (status, created_at)
  where status in ('queued', 'needs_render');

alter table public.collection_items enable row level security;

-- Private: the earlier blanket anon grant only covered tables that existed
-- then, and Supabase may add default privileges, so revoke explicitly.
revoke all on public.collection_items from anon;
revoke all on public.collection_items from authenticated;

-- The owner reads their items and may change only reading state and their
-- own note. Inserts and AI fields are written by the server (service_role).
grant select on public.collection_items to authenticated;
grant update (read_at, is_archived, user_note) on public.collection_items to authenticated;
grant all on public.collection_items to service_role;

create policy "collection_items_select_own"
  on public.collection_items for select to authenticated
  using (profile_id = (select auth.uid()) and (select public.is_current_profile()));

create policy "collection_items_update_own"
  on public.collection_items for update to authenticated
  using (profile_id = (select auth.uid()) and (select public.is_current_profile()))
  with check (profile_id = (select auth.uid()) and (select public.is_current_profile()));
