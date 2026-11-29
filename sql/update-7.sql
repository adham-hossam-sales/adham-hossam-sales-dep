-- update 7: a group can belong to any course (rounds are shared)
alter table public.groups alter column course drop not null;
-- why a client was not interested
alter table public.leads add column if not exists lost_reason text;
