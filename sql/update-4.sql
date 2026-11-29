-- update-4: Rounds sheets (private), Rounds role, reservation extras, team-leader / admin reports

-- 1) New role "ops" (Rounds) + per-person Rounds access
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check check (role in ('admin','tl','agent','ops'));
alter table public.profiles add column if not exists rounds_access boolean not null default false;

create or replace function public.has_rounds() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and (role in ('admin','ops') or rounds_access) from public.profiles where id = auth.uid()), false);
$$;
grant execute on function public.has_rounds() to authenticated;

-- 2) Extra reservation details that the rounds sheet needs
alter table public.reservations add column if not exists plan    text;   -- Cash / Installments
alter table public.reservations add column if not exists email   text;
alter table public.reservations add column if not exists paid_to text;   -- wallet / InstaPay number the money went to

-- 3) Rounds and their sheet rows
create table if not exists public.rounds (
  id         bigserial primary key,
  name       text not null unique,          -- Round 41, R36 Alex …
  region     text not null default 'Cairo', -- Cairo / Alex / Online / Other
  course     text,
  status     text not null default 'Open',  -- Open / Closed
  notes      text,
  sort       int,
  created_at timestamptz not null default now()
);

create table if not exists public.round_entries (
  id             bigserial primary key,
  round_id       bigint not null references public.rounds(id) on delete cascade,
  reservation_id bigint unique references public.reservations(id) on delete set null,
  group_id       bigint references public.groups(id) on delete set null,
  booked_on      text,     -- booking date as written in the sheet (d/m)
  ref            text,     -- code
  name           text,
  phone          text,
  deposit        numeric,
  received_on    text,     -- VC 010… / IP Adham
  agent          text,
  location       text,     -- group: place + day + time
  plan           text,     -- كاش 13000 / قسط 14500
  notes          text,
  email          text,
  status         text not null default 'Active', -- Active / Deferred in / Deferred out / Withdrawn / Later start
  source         text not null default 'system', -- system / sheet / manual
  sort           int,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  updated_by     uuid
);
create index if not exists round_entries_round on public.round_entries(round_id);

alter table public.rounds        enable row level security;
alter table public.round_entries enable row level security;
drop policy if exists rounds_all on public.rounds;
drop policy if exists round_entries_all on public.round_entries;
create policy rounds_all        on public.rounds        for all using (public.has_rounds()) with check (public.has_rounds());
create policy round_entries_all on public.round_entries for all using (public.has_rounds()) with check (public.has_rounds());
grant select, insert, update, delete on public.rounds, public.round_entries to authenticated;
grant usage, select on sequence public.rounds_id_seq, public.round_entries_id_seq to authenticated;

-- 4) Every reservation that has a group goes into that group's round automatically
create or replace function public.sync_round_entry() returns trigger
language plpgsql security definer set search_path = public as $$
declare g record; rid bigint; ag text; loc text;
begin
  if new.group_id is null then return new; end if;
  select * into g from public.groups where id = new.group_id;
  if g.id is null or coalesce(trim(g.name),'') = '' then return new; end if;
  insert into public.rounds(name, course) values (trim(g.name), g.course) on conflict (name) do nothing;
  select id into rid from public.rounds where name = trim(g.name);
  select name into ag from public.profiles where id = new.agent_id;
  loc := nullif(trim(coalesce(g.location,'') || ' ' || coalesce(g.schedule,'')), '');
  insert into public.round_entries(round_id, reservation_id, group_id, booked_on, ref, name, phone, deposit, received_on, agent, location, plan, notes, email, status, source)
  values (rid, new.id, new.group_id, to_char(new.res_date, 'FMDD/FMMM'), new.code, new.client_name, new.phone, new.amount,
          nullif(trim(coalesce(new.method,'') || ' ' || coalesce(new.paid_to,'')), ''), ag, loc,
          nullif(trim(coalesce(new.plan,'') || ' ' || coalesce(new.price::text,'')), ''), new.notes, new.email,
          case when new.status in ('Cancelled','Refunded') then 'Withdrawn' else 'Active' end, 'system')
  on conflict (reservation_id) do update set
    round_id = excluded.round_id, group_id = excluded.group_id, name = excluded.name, phone = excluded.phone,
    deposit = excluded.deposit, received_on = excluded.received_on, agent = excluded.agent, location = excluded.location,
    plan = excluded.plan, email = coalesce(excluded.email, public.round_entries.email),
    status = case when new.status in ('Cancelled','Refunded') then 'Withdrawn' else public.round_entries.status end,
    updated_at = now();
  return new;
end $$;
drop trigger if exists reservations_round_sync on public.reservations;
create trigger reservations_round_sync after insert or update on public.reservations
  for each row execute function public.sync_round_entry();

-- put reservations that are already in a group into their round
update public.reservations set group_id = group_id where group_id is not null;

-- 5) Team leader / admin daily reports
create table if not exists public.manager_reports (
  id          bigserial primary key,
  author_id   uuid not null references public.profiles(id) on delete cascade,
  report_date date not null,
  team        jsonb not null default '[]'::jsonb,  -- the team's numbers for that day, saved with the report
  done_today  text,
  team_notes  text,
  tomorrow    text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (author_id, report_date)
);
alter table public.manager_reports enable row level security;
drop policy if exists mrep_select on public.manager_reports;
drop policy if exists mrep_insert on public.manager_reports;
drop policy if exists mrep_update on public.manager_reports;
drop policy if exists mrep_delete on public.manager_reports;
create policy mrep_select on public.manager_reports for select using (author_id = auth.uid() or public.is_admin());
create policy mrep_insert on public.manager_reports for insert with check (author_id = auth.uid() and public.is_manager());
create policy mrep_update on public.manager_reports for update using (author_id = auth.uid() and public.is_manager());
create policy mrep_delete on public.manager_reports for delete using (public.is_admin());
grant select, insert, update, delete on public.manager_reports to authenticated;
grant usage, select on sequence public.manager_reports_id_seq to authenticated;
