-- update-19: Mentors. A mentor sees only the groups chosen for them, read-only (students + updates).
-- A "Team Leader Mentor" sees every group read-only and manages the mentors on their team (which groups each one follows).

-- 1) the two new roles
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','tl','agent','ops','mentor','mentor_tl'));

create or replace function public.is_mentor_tl() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and role = 'mentor_tl' from public.profiles where id = auth.uid()), false);
$$;
grant execute on function public.is_mentor_tl() to authenticated;

-- 2) which groups each mentor follows
create table if not exists public.mentor_groups (
  mentor_id   uuid   not null references public.profiles(id) on delete cascade,
  group_id    bigint not null references public.groups(id)   on delete cascade,
  assigned_by uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now(),
  primary key (mentor_id, group_id)
);
create index if not exists mentor_groups_group on public.mentor_groups(group_id);
alter table public.mentor_groups enable row level security;

-- may the signed-in person manage this mentor? (admin: anyone; Team Leader Mentor: the mentors on their team)
create or replace function public.can_manage_mentor(m uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.is_admin() or (public.is_mentor_tl() and exists(select 1 from public.profiles p where p.id = m and p.role = 'mentor' and p.tl_id = auth.uid()));
$$;
grant execute on function public.can_manage_mentor(uuid) to authenticated;

drop policy if exists mg_select on public.mentor_groups;
drop policy if exists mg_write  on public.mentor_groups;
create policy mg_select on public.mentor_groups for select using (mentor_id = auth.uid() or public.can_manage_mentor(mentor_id) or public.is_mentor_tl());
create policy mg_write  on public.mentor_groups for all using (public.can_manage_mentor(mentor_id)) with check (public.can_manage_mentor(mentor_id));
grant select, insert, update, delete on public.mentor_groups to authenticated;

-- 3) can the signed-in person look at this group (read-only)?
create or replace function public.can_mentor_group(g bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select public.me_active() and (public.is_admin() or public.has_rounds() or public.is_mentor_tl()
    or exists(select 1 from public.mentor_groups mg where mg.mentor_id = auth.uid() and mg.group_id = g));
$$;
grant execute on function public.can_mentor_group(bigint) to authenticated;

-- 4) the round log remembers the group, so a mentor sees the updates of their group (also people who left it)
alter table public.round_entry_log add column if not exists group_id bigint;
alter table public.round_entry_log add column if not exists old_group_id bigint;
create index if not exists round_entry_log_group on public.round_entry_log(group_id, at desc);
create index if not exists round_entry_log_oldgroup on public.round_entry_log(old_group_id, at desc);

create or replace function public.log_round_entry() returns trigger
language plpgsql security definer set search_path = public as $$
declare ch jsonb := '{}'::jsonb; f text; o jsonb; n jsonb; who uuid := auth.uid(); wname text; rname text;
begin
  select name into wname from public.profiles where id = who;
  if tg_op = 'DELETE' then
    select name into rname from public.rounds where id = old.round_id;
    insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name, group_id)
    values (old.id, old.round_id, rname, old.name, old.phone, 'removed', jsonb_build_object('status', jsonb_build_array(old.status, null)), who, wname, old.group_id);
    return old;
  end if;
  select name into rname from public.rounds where id = new.round_id;
  if tg_op = 'INSERT' then
    insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name, group_id)
    values (new.id, new.round_id, rname, new.name, new.phone, 'added',
            jsonb_build_object('status', jsonb_build_array(null, new.status), 'location', jsonb_build_array(null, new.location), 'source', jsonb_build_array(null, new.source)), who, wname, new.group_id);
    return new;
  end if;
  foreach f in array array['status','location','group_id','name','phone','agent','deposit','plan','notes','booked_on','received_on','email'] loop
    o := to_jsonb(old) -> f; n := to_jsonb(new) -> f;
    if o is distinct from n then ch := ch || jsonb_build_object(f, jsonb_build_array(o, n)); end if;
  end loop;
  if old.round_id is distinct from new.round_id then
    ch := ch || jsonb_build_object('round', jsonb_build_array((select name from public.rounds where id = old.round_id), rname));
  end if;
  if ch <> '{}'::jsonb then
    insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name, group_id, old_group_id)
    values (new.id, new.round_id, rname, new.name, new.phone, 'changed', ch, who, wname, new.group_id,
            case when old.group_id is distinct from new.group_id then old.group_id end);
    if old.round_id is distinct from new.round_id then
      insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name, group_id, old_group_id)
      values (new.id, old.round_id, (select name from public.rounds where id = old.round_id), new.name, new.phone, 'changed', ch, who, wname, new.group_id,
              case when old.group_id is distinct from new.group_id then old.group_id end);
    end if;
  end if;
  return new;
end $$;

-- fill the group on the log rows written before today
update public.round_entry_log l set group_id = e.group_id from public.round_entries e where e.id = l.entry_id and l.group_id is null;
update public.round_entry_log set old_group_id = nullif(changes->'group_id'->>0, '')::bigint
 where old_group_id is null and jsonb_typeof(changes->'group_id'->0) = 'number';

-- 5) read-only views for mentors: only the safe columns (no money, plan, agent or notes)
create or replace function public.mentor_group_counts() returns table(group_id bigint, attending int, total int)
language sql stable security definer set search_path = public as $$
  select e.group_id, count(*) filter (where e.status in ('Active','Deferred in'))::int, count(*)::int
    from public.round_entries e
   where e.group_id is not null and public.can_mentor_group(e.group_id)
   group by e.group_id;
$$;
grant execute on function public.mentor_group_counts() to authenticated;

create or replace function public.mentor_group_students(p_group bigint)
returns table(id bigint, name text, phone text, email text, status text, location text, round_name text, booked_on text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_mentor_group(p_group) then raise exception 'You don''t have access to this group'; end if;
  return query select e.id, e.name, e.phone, e.email, e.status, e.location, r.name, e.booked_on
    from public.round_entries e left join public.rounds r on r.id = e.round_id
   where e.group_id = p_group
   order by (e.status in ('Active','Deferred in')) desc, e.name;
end $$;
grant execute on function public.mentor_group_students(bigint) to authenticated;

create or replace function public.mentor_group_updates(p_group bigint, p_limit int default 300)
returns table(at timestamptz, action text, person text, phone text, changes jsonb, by_name text, round_name text, left_group boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_mentor_group(p_group) then raise exception 'You don''t have access to this group'; end if;
  return query
    select l.at, l.action, l.person, l.phone,
           (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(coalesce(l.changes, '{}'::jsonb)) x(k, v)
             where k in ('status','location','group_id','name','phone','email','round')),
           l.by_name, l.round_name, (l.old_group_id = p_group and l.group_id is distinct from p_group)
      from public.round_entry_log l
     where l.group_id = p_group or l.old_group_id = p_group
     order by l.at desc
     limit greatest(1, least(p_limit, 1000));
end $$;
grant execute on function public.mentor_group_updates(bigint, int) to authenticated;

-- 6) transfer screenshots are for the sales / operations side only
create or replace function public.is_sales_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and role in ('admin','tl','agent','ops') from public.profiles where id = auth.uid()), false);
$$;
grant execute on function public.is_sales_staff() to authenticated;
drop policy if exists proofs_insert on storage.objects;
drop policy if exists proofs_select on storage.objects;
create policy proofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and public.is_sales_staff());
create policy proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and public.is_sales_staff());

-- 7) keep the mentor assignments in the daily backup
create or replace function public.take_backup() returns int
language plpgsql security definer set search_path = public as $$
declare t text; d date := (now() at time zone 'Africa/Cairo')::date; n int := 0; c int;
begin
  -- cron runs with no user; from the app only an admin may run it
  if auth.uid() is not null and not public.is_admin() then raise exception 'Only an admin can run a backup'; end if;
  foreach t in array array['profiles','settings','courses','groups','leads','lead_events','reservations','reservation_payments',
                            'rounds','round_entries','round_entry_log','daily_reports','manager_reports','interns','intern_interviews','staff_log','course_offers','round_payments','mentor_groups'] loop
    if to_regclass('public.'||t) is null then continue; end if;
    execute format('insert into public.backup_snapshots(day, tbl, rows, data)
                    select $1, %L, count(*), coalesce(jsonb_agg(to_jsonb(x)), ''[]''::jsonb) from public.%I x
                    on conflict (day, tbl) do update set rows = excluded.rows, data = excluded.data, created_at = now()', t, t)
      using d;
    n := n + 1;
  end loop;
  delete from public.backup_snapshots where day < d - 30;
  return n;
end $$;
