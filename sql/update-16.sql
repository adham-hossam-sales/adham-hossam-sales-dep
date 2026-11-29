-- update-16: (1) change log for round entries  (2) daily backup snapshots of every table
-- ---------- 1) round change log ----------
create table if not exists public.round_entry_log (
  id         bigserial primary key,
  entry_id   bigint,
  round_id   bigint,
  round_name text,
  person     text,
  phone      text,
  action     text not null,          -- added / changed / removed
  changes    jsonb,                  -- {"status":["Active","Withdrawn"], ...}
  by         uuid,
  by_name    text,
  at         timestamptz not null default now()
);
create index if not exists round_entry_log_round on public.round_entry_log(round_id, at desc);
create index if not exists round_entry_log_entry on public.round_entry_log(entry_id, at desc);
alter table public.round_entry_log enable row level security;
drop policy if exists round_log_select on public.round_entry_log;
create policy round_log_select on public.round_entry_log for select using (public.has_rounds());

create or replace function public.log_round_entry() returns trigger
language plpgsql security definer set search_path = public as $$
declare ch jsonb := '{}'::jsonb; f text; o jsonb; n jsonb; who uuid := auth.uid(); wname text; rname text; r record;
begin
  select name into wname from public.profiles where id = who;
  if tg_op = 'DELETE' then
    select name into rname from public.rounds where id = old.round_id;
    insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name)
    values (old.id, old.round_id, rname, old.name, old.phone, 'removed', jsonb_build_object('status', jsonb_build_array(old.status, null)), who, wname);
    return old;
  end if;
  select name into rname from public.rounds where id = new.round_id;
  if tg_op = 'INSERT' then
    insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name)
    values (new.id, new.round_id, rname, new.name, new.phone, 'added',
            jsonb_build_object('status', jsonb_build_array(null, new.status), 'location', jsonb_build_array(null, new.location), 'source', jsonb_build_array(null, new.source)), who, wname);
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
    insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name)
    values (new.id, new.round_id, rname, new.name, new.phone, 'changed', ch, who, wname);
    -- a move also shows in the round it left
    if old.round_id is distinct from new.round_id then
      insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name)
      values (new.id, old.round_id, (select name from public.rounds where id = old.round_id), new.name, new.phone, 'changed', ch, who, wname);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists round_entries_log on public.round_entries;
create trigger round_entries_log after insert or update or delete on public.round_entries
  for each row execute function public.log_round_entry();

-- ---------- 2) daily backups ----------
create table if not exists public.backup_snapshots (
  id         bigserial primary key,
  day        date not null,
  tbl        text not null,
  rows       int  not null,
  data       jsonb,
  created_at timestamptz not null default now(),
  unique (day, tbl)
);
alter table public.backup_snapshots enable row level security;
drop policy if exists backups_select on public.backup_snapshots;
create policy backups_select on public.backup_snapshots for select using (public.is_admin());

create or replace function public.take_backup() returns int
language plpgsql security definer set search_path = public as $$
declare t text; d date := (now() at time zone 'Africa/Cairo')::date; n int := 0; c int;
begin
  -- cron runs with no user; from the app only an admin may run it
  if auth.uid() is not null and not public.is_admin() then raise exception 'Only an admin can run a backup'; end if;
  foreach t in array array['profiles','settings','courses','groups','leads','lead_events','reservations','reservation_payments',
                            'rounds','round_entries','round_entry_log','daily_reports','manager_reports','interns','intern_interviews','staff_log'] loop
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
revoke all on function public.take_backup() from public;
grant execute on function public.take_backup() to authenticated;
-- nightly at 01:00 UTC = 03:00 Cairo
create extension if not exists pg_cron;
select cron.unschedule(jobid) from cron.job where jobname = 'daily-backup';
select cron.schedule('daily-backup', '0 1 * * *', 'select public.take_backup()');
-- first backup now
select public.take_backup();
