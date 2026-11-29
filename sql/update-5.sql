-- update 5: a reservation can be put in a round before its group (place / time) is chosen,
-- and a reservation finds the student's row that came from the Google Sheet instead of adding a second row.
alter table public.reservations add column if not exists round_name text;

create or replace function public.sync_round_entry() returns trigger
language plpgsql security definer set search_path = public as $$
declare g record; rid bigint; ag text; loc text; rname text; gid bigint; crs text; ph text;
begin
  if new.group_id is not null then
    select * into g from public.groups where id = new.group_id;
    if g.id is null or coalesce(trim(g.name),'') = '' then return new; end if;
    rname := trim(g.name); gid := g.id; crs := g.course;
    loc := nullif(trim(coalesce(g.location,'') || ' ' || coalesce(g.schedule,'')), '');
  elsif coalesce(trim(new.round_name),'') <> '' then
    rname := trim(new.round_name); gid := null; crs := new.course; loc := null;
  else
    return new;
  end if;
  insert into public.rounds(name, course) values (rname, crs) on conflict (name) do nothing;
  select id into rid from public.rounds where name = rname;
  select name into ag from public.profiles where id = new.agent_id;
  -- same student already in this round from the sheet (same last 10 digits of the mobile): link that row
  ph := right(regexp_replace(coalesce(new.phone,''), '\D', '', 'g'), 10);
  if length(ph) >= 8 and not exists (select 1 from public.round_entries where reservation_id = new.id) then
    update public.round_entries set reservation_id = new.id
     where id = (select id from public.round_entries
                  where round_id = rid and reservation_id is null
                    and right(regexp_replace(coalesce(phone,''), '\D', '', 'g'), 10) = ph
                  order by id limit 1);
  end if;
  insert into public.round_entries(round_id, reservation_id, group_id, booked_on, ref, name, phone, deposit, received_on, agent, location, plan, notes, email, status, source)
  values (rid, new.id, gid, to_char(new.res_date, 'FMDD/FMMM'), new.code, new.client_name, new.phone, new.amount,
          nullif(trim(coalesce(new.method,'') || ' ' || coalesce(new.paid_to,'')), ''), ag, loc,
          nullif(trim(coalesce(new.plan,'') || ' ' || coalesce(new.price::text,'')), ''), new.notes, new.email,
          case when new.status in ('Cancelled','Refunded') then 'Withdrawn' else 'Active' end, 'system')
  on conflict (reservation_id) do update set
    round_id = excluded.round_id, group_id = excluded.group_id, name = excluded.name, phone = excluded.phone,
    deposit = excluded.deposit, received_on = excluded.received_on, agent = excluded.agent,
    -- the group's place/time wins; with no group yet, keep what the rounds team chose (same round only)
    location = case when excluded.location is not null then excluded.location
                    when public.round_entries.round_id = excluded.round_id then public.round_entries.location
                    else null end,
    ref = coalesce(public.round_entries.ref, excluded.ref),
    booked_on = coalesce(public.round_entries.booked_on, excluded.booked_on),
    plan = excluded.plan, email = coalesce(excluded.email, public.round_entries.email),
    status = case when new.status in ('Cancelled','Refunded') then 'Withdrawn' else public.round_entries.status end,
    updated_at = now();
  return new;
end $$;
