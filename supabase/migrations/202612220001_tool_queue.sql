-- Fewer decisions (2026-12-22): tools are put to the owner three at a time, and
-- the collect job closes the ones nobody needs (lib/library/tidy.ts).

alter table public.collection_items
  -- When tool_status last changed; equal to created_at while nobody has touched it.
  add column tool_status_at timestamptz not null default now(),
  -- When the tool was last put on 今天 for a decision.
  add column tool_offered_at timestamptz,
  -- Why the job closed the tool. Null when the owner set the status.
  add column tool_status_note text check (char_length(tool_status_note) <= 300);

update public.collection_items set tool_status_at = created_at where tool_status = 'unseen';

create function public.stamp_tool_status()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.tool_status is distinct from old.tool_status then
    new.tool_status_at := now();
    -- A change that brings no new reason is the owner's: drop the job's old one.
    if new.tool_status_note is not distinct from old.tool_status_note then
      new.tool_status_note := null;
    end if;
  end if;
  return new;
end;
$$;

create trigger collection_items_stamp_tool_status
  before update of tool_status on public.collection_items
  for each row execute function public.stamp_tool_status();
