-- GitHub 每週 5 個: the weekly job saves its picks as collection cards with
-- source 'github' (scripts/github-tools.ts, service role only).
alter table public.collection_items drop constraint collection_items_source_check;
alter table public.collection_items add constraint collection_items_source_check check (
  source in ('shortcut', 'muse', 'import', 'rss', 'manual', 'github')
);
