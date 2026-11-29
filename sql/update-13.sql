-- update-13: a refunded reservation stays in its round, marked 'Refunded' (orange). Cancelled still becomes 'Withdrawn'.
create or replace function public.sync_round_entry() returns trigger
language plpgsql security definer set search_path = public as $$
declare g record; rid bigint; ag text; loc text; rname text; gid bigint; crs text; ph text; moved boolean;
begin
  if new.group_id is not null then
    select * into g from public.groups where id = new.group_id;
    if g.id is null or coalesce(trim(g.name),'') = '' then return new; end if;
    rname := trim(g.name); gid := g.id; crs := g.course;
    loc := nullif(trim(coalesce(g.location,'') || ' ' || coalesce(g.schedule,'')), '');
  elsif coalesce(trim(new.round_name),'') <> '' then
    rname := trim(new.round_name); gid := null; crs := new.course; loc := null;
  else
    -- no round picked: put the booking in the newest open round for this course, place not chosen yet
    select r.name into rname from public.rounds r
     where r.status <> 'Closed' and r.name ~* '^round\s*\d+' and (r.course is null or new.course is null or r.course = new.course)
     order by (substring(r.name from '\d+'))::int desc limit 1;
    if rname is null then return new; end if;
    gid := null; crs := new.course; loc := null;
  end if;
  -- the round / group only changes when sales changes it; otherwise a deferral done in Rounds stays
  moved := tg_op = 'INSERT' or old.group_id is distinct from new.group_id or old.round_name is distinct from new.round_name;
  if tg_op <> 'INSERT' and new.group_id is null and coalesce(trim(new.round_name),'') = '' and exists (select 1 from public.round_entries where reservation_id = new.id) then moved := false; end if;
  insert into public.rounds(name, course) values (rname, crs) on conflict (name) do nothing;
  select id into rid from public.rounds where name = rname;
  select name into ag from public.profiles where id = new.agent_id;
  ph := right(regexp_replace(coalesce(new.phone,''), '\D', '', 'g'), 10);
  if length(ph) >= 8 and not exists (select 1 from public.round_entries where reservation_id = new.id) then
    update public.round_entries set reservation_id = new.id
     where id = (select id from public.round_entries
                  where round_id = rid and reservation_id is null
                    and right(regexp_replace(coalesce(phone,''), '\D', '', 'g'), 10) = ph
                  order by id limit 1);
  end if;
  insert into public.round_entries(round_id, reservation_id, group_id, booked_on, ref, name, phone, deposit, received_on, agent, location, plan, notes, email, status, source)
  values (rid, new.id, gid, to_char(coalesce(new.res_date, (now() at time zone 'Africa/Cairo')::date), 'FMDD/FMMM/YYYY'), new.code, new.client_name, new.phone, new.amount,
          nullif(trim(coalesce(new.method,'') || ' ' || coalesce(new.paid_to,'')), ''), ag, loc,
          nullif(trim(coalesce(new.plan,'') || ' ' || coalesce(new.price::text,'')), ''), new.notes, new.email,
          case when new.status = 'Refunded' then 'Refunded' when new.status = 'Cancelled' then 'Withdrawn' else 'Active' end, 'system')
  on conflict (reservation_id) do update set
    round_id = case when moved then excluded.round_id else public.round_entries.round_id end,
    group_id = case when not moved then public.round_entries.group_id
                    when excluded.group_id is not null then excluded.group_id
                    when public.round_entries.round_id = excluded.round_id then public.round_entries.group_id
                    else null end,
    name = excluded.name, phone = excluded.phone,
    deposit = excluded.deposit, received_on = excluded.received_on, agent = excluded.agent,
    location = case when not moved then public.round_entries.location
                    when excluded.location is not null then excluded.location
                    when public.round_entries.round_id = excluded.round_id then public.round_entries.location
                    else null end,
    ref = coalesce(public.round_entries.ref, excluded.ref),
    booked_on = coalesce(public.round_entries.booked_on, excluded.booked_on),
    plan = excluded.plan, email = coalesce(excluded.email, public.round_entries.email),
    status = case when new.status = 'Refunded' then 'Refunded'
                  when new.status = 'Cancelled' then 'Withdrawn'
                  when public.round_entries.status = 'Refunded' then 'Active'  -- refund undone
                  else public.round_entries.status end,
    updated_at = now();
  return new;
end $$;
-- existing rows of refunded reservations
update public.round_entries e set status = 'Refunded', updated_at = now()
  from public.reservations r where r.id = e.reservation_id and r.status = 'Refunded' and e.status = 'Withdrawn';
