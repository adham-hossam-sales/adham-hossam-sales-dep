-- update-11: No Answer / Not Available come back the next day automatically as a call-again reminder.
-- Fires on every new call attempt or status change. A future follow-up the agent picked is kept.
create or replace function public.leads_no_reach_followup() returns trigger
language plpgsql as $$
declare d date := (now() at time zone 'Africa/Cairo')::date;
begin
  if new.status in ('No Answer','Not Available')
     and (tg_op = 'INSERT' or old.status is distinct from new.status or old.calls_count is distinct from new.calls_count)
     and new.follow_up_at is null
     and (new.follow_up is null or new.follow_up <= d) then
    new.follow_up := d + 1;
  end if;
  return new;
end $$;
drop trigger if exists leads_no_reach_followup on public.leads;
create trigger leads_no_reach_followup before insert or update of status, calls_count, follow_up, follow_up_at on public.leads
  for each row execute function public.leads_no_reach_followup();
