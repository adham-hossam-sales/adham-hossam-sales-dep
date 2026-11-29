-- update 6: follow-ups and call-backs at a set time (same day allowed)
alter table public.leads add column if not exists follow_up_at timestamptz;
create index if not exists leads_follow_up_at_idx on public.leads (agent_id, follow_up_at) where follow_up_at is not null;
