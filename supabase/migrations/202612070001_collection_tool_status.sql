-- Tool list for the collection library (ai-brain plan v1, 2026-12-07).
-- collect marks installable tools; the owner can correct that and sets the
-- tool status from the site. Statuses: unseen 未看, want_to_try 想試,
-- installed 已安裝, not_needed 不需要, tried_bad 試過不好用.

alter table public.collection_items
  add column is_tool boolean not null default false,
  add column tool_name text check (char_length(tool_name) <= 200),
  add column tool_status text not null default 'unseen' check (
    tool_status in ('unseen', 'want_to_try', 'installed', 'not_needed', 'tried_bad')
  );

-- Column grants add to the existing (read_at, is_archived, user_note) grant.
grant update (is_tool, tool_name, tool_status) on public.collection_items to authenticated;
