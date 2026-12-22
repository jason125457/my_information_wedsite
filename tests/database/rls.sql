\set ON_ERROR_STOP on

insert into auth.users (id, email)
values
  ('20000000-0000-4000-8000-000000000001', 'owner@example.com'),
  ('20000000-0000-4000-8000-000000000002', 'other@example.com');

insert into public.profiles (id, email)
values ('20000000-0000-4000-8000-000000000001', 'owner@example.com');

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"email":"owner@example.com"}', true);

do $$
begin
  if (select count(*) from public.topics) <> 7 then
    raise exception 'the provisioned owner must be able to read all seeded topics';
  end if;
end;
$$;

insert into public.topic_preferences (profile_id, topic_id, weight)
values (
  '20000000-0000-4000-8000-000000000001',
  '10000000-0000-4000-8000-000000000001',
  5
);

insert into public.story_state (profile_id, story_id, is_saved, saved_at)
values (
  '20000000-0000-4000-8000-000000000001',
  '40000000-0000-4000-8000-000000000001',
  true,
  now()
);

do $$
begin
  if (select count(*) from public.stories) <> 4 then
    raise exception 'the provisioned owner must be able to read seeded stories';
  end if;
  if not exists (
    select 1 from public.story_state
    where profile_id = '20000000-0000-4000-8000-000000000001'
      and story_id = '40000000-0000-4000-8000-000000000001'
      and is_saved
  ) then
    raise exception 'the owner must be able to persist story state';
  end if;
end;
$$;
commit;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"email":"other@example.com"}', true);

do $$
begin
  if (select count(*) from public.profiles) <> 0 then
    raise exception 'an unprovisioned user must not read the owner profile';
  end if;
  if (select count(*) from public.topics) <> 0 then
    raise exception 'an unprovisioned user must not read global feed data';
  end if;
  if (select count(*) from public.story_state) <> 0 then
    raise exception 'an unprovisioned user must not read owner story state';
  end if;

  begin
    insert into public.topic_preferences (profile_id, topic_id, weight)
    values (
      '20000000-0000-4000-8000-000000000001',
      '10000000-0000-4000-8000-000000000001',
      1
    );
    raise exception 'an unprovisioned user unexpectedly wrote owner preferences';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;
rollback;

begin;
set local role anon;
do $$
begin
  if (select count(*) from public.topics) <> 7 then
    raise exception 'anonymous users must be able to read public topics';
  end if;
  if (select count(*) from public.stories) <> 4 then
    raise exception 'anonymous users must be able to read public stories';
  end if;
  if (select count(*) from public.story_state) <> 0 then
    raise exception 'anonymous users must not read personal story state';
  end if;

  begin
    insert into public.story_state (profile_id, story_id, is_saved)
    values (
      '20000000-0000-4000-8000-000000000001',
      '40000000-0000-4000-8000-000000000002',
      true
    );
    raise exception 'anonymous users unexpectedly wrote personal story state';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;
rollback;

begin;
set local role service_role;
do $$
begin
  if (select count(*) from public.topics) <> 7 then
    raise exception 'service_role must retain ingestion access';
  end if;
  if (select count(*) from public.stories) <> 4 then
    raise exception 'all migrations must run before database verification';
  end if;
end;
$$;
rollback;

-- Private collection library (202612040001_collection_library.sql)
insert into public.collection_items (id, profile_id, url, canonical_url, status)
values (
  '50000000-0000-4000-8000-000000000001',
  '20000000-0000-4000-8000-000000000001',
  'https://example.com/post',
  'https://example.com/post',
  'queued'
);

begin;
set local role anon;
do $$
begin
  begin
    perform count(*) from public.collection_items;
    raise exception 'anonymous users must not be able to read the collection library';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"email":"other@example.com"}', true);
do $$
begin
  if (select count(*) from public.collection_items) <> 0 then
    raise exception 'an unprovisioned user must not read the owner collection';
  end if;
end;
$$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"email":"owner@example.com"}', true);
do $$
begin
  if (select count(*) from public.collection_items) <> 1 then
    raise exception 'the owner must be able to read their collection';
  end if;

  update public.collection_items set read_at = now(), is_archived = true, user_note = 'note'
  where id = '50000000-0000-4000-8000-000000000001';

  update public.collection_items set is_tool = true, tool_name = 'ponytail', tool_status = 'installed'
  where id = '50000000-0000-4000-8000-000000000001';
  if not exists (select 1 from public.collection_items where is_tool and tool_status = 'installed') then
    raise exception 'the owner must be able to set the tool status';
  end if;

  begin
    update public.collection_items set tool_offered_at = now()
    where id = '50000000-0000-4000-8000-000000000001';
    raise exception 'only the job may offer tools';
  exception
    when insufficient_privilege then null;
  end;

  begin
    update public.collection_items set tool_status = 'bogus'
    where id = '50000000-0000-4000-8000-000000000001';
    raise exception 'tool_status must reject unknown values';
  exception
    when check_violation then null;
  end;
  if not exists (select 1 from public.collection_items where read_at is not null and is_archived) then
    raise exception 'the owner must be able to update reading state';
  end if;

  begin
    update public.collection_items set summary = 'forged'
    where id = '50000000-0000-4000-8000-000000000001';
    raise exception 'the owner must not be able to overwrite AI fields from the client';
  exception
    when insufficient_privilege then null;
  end;

  begin
    insert into public.collection_items (profile_id, url, canonical_url)
    values ('20000000-0000-4000-8000-000000000001', 'https://example.com/x', 'https://example.com/x');
    raise exception 'collection inserts must be server-only';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;
rollback;

begin;
set local role service_role;
do $$
begin
  if (select count(*) from public.collection_items) <> 1 then
    raise exception 'service_role must manage the collection library';
  end if;
end;
$$;
rollback;

-- Notes synced from ai-brain (202612100001_brain_notes.sql)
insert into public.brain_notes (slug, kind, title, note_date)
values ('podcasts/2026-12-09-sample', 'podcast', 'Sample', '2026-12-09');

begin;
set local role anon;
do $$
begin
  begin
    perform count(*) from public.brain_notes;
    raise exception 'anonymous users must not be able to read notes';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"email":"other@example.com"}', true);
do $$
begin
  if (select count(*) from public.brain_notes) <> 0 then
    raise exception 'an unprovisioned user must not read notes';
  end if;
end;
$$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"email":"owner@example.com"}', true);
do $$
begin
  if (select count(*) from public.brain_notes) <> 1 then
    raise exception 'the owner must be able to read notes';
  end if;
  begin
    update public.brain_notes set title = 'forged';
    raise exception 'notes must be read-only for the owner';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;
rollback;

-- Tool research synced from ai-brain and the 要裝 status (202612110001_tool_research.sql)
insert into public.tool_research (item_id, slug, title)
values ('50000000-0000-4000-8000-000000000001', 'sample-tool', 'Sample tool');

begin;
set local role anon;
do $$
begin
  begin
    perform count(*) from public.tool_research;
    raise exception 'anonymous users must not be able to read tool research';
  exception
    when insufficient_privilege then null;
  end;
end;
$$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000002', true);
select set_config('request.jwt.claims', '{"email":"other@example.com"}', true);
do $$
begin
  if (select count(*) from public.tool_research) <> 0 then
    raise exception 'an unprovisioned user must not read tool research';
  end if;
end;
$$;
rollback;

begin;
set local role authenticated;
select set_config('request.jwt.claim.sub', '20000000-0000-4000-8000-000000000001', true);
select set_config('request.jwt.claims', '{"email":"owner@example.com"}', true);
do $$
begin
  if (select count(*) from public.tool_research) <> 1 then
    raise exception 'the owner must be able to read tool research';
  end if;
  begin
    update public.tool_research set title = 'forged';
    raise exception 'tool research must be read-only for the owner';
  exception
    when insufficient_privilege then null;
  end;
  update public.collection_items set tool_status = 'to_install' where id = '50000000-0000-4000-8000-000000000001';
  if not found then
    raise exception 'the owner must be able to mark a tool 要裝';
  end if;
end;
$$;
rollback;

-- Tool status timestamps and the job's reason (202612220001_tool_queue.sql)
begin;
update public.collection_items set tool_status_at = '2026-12-01', tool_status = 'unseen'
where id = '50000000-0000-4000-8000-000000000001';
do $$
declare
  item public.collection_items;
begin
  update public.collection_items set tool_status = 'not_needed', tool_status_note = 'macOS only'
  where id = '50000000-0000-4000-8000-000000000001' returning * into item;
  if item.tool_status_at < now() or item.tool_status_note is distinct from 'macOS only' then
    raise exception 'closing a tool must stamp the time and keep the reason';
  end if;

  update public.collection_items set tool_status = 'want_to_try'
  where id = '50000000-0000-4000-8000-000000000001' returning * into item;
  if item.tool_status_note is not null then
    raise exception 'a status set by the owner must drop the reason';
  end if;
end;
$$;
rollback;
