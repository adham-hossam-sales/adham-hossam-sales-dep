-- update 10: "Later start" students moved on to a later round, so they don't take a seat
create or replace function public.group_taken(gid bigint) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.round_entries
   where group_id = gid and status in ('Active','Deferred in') $$;
create or replace function public.group_seats() returns table(group_id bigint, taken int)
language sql stable security definer set search_path = public as $$
  select e.group_id, count(*)::int from public.round_entries e
   where e.group_id is not null and e.status in ('Active','Deferred in') group by e.group_id $$;
