-- =====================================================================
--  Sales Desk — database schema for Supabase
--  Paste this whole file into Supabase → SQL Editor → New query → Run.
--  Safe to run once on a new, empty project.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- tables ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  name        text not null,
  email       text,
  phone       text,
  role        text not null default 'agent' check (role in ('admin','tl','agent')),
  tl_id       uuid references public.profiles(id) on delete set null,
  active      boolean not null default true,
  start_date  date not null default current_date,
  end_date    date,
  intern      boolean not null default false,
  salary      numeric,
  notes       text,
  created_at  timestamptz not null default now()
);

create table if not exists public.settings (
  key   text primary key,
  value jsonb not null
);

create table if not exists public.courses (
  id      bigserial primary key,
  name    text not null unique,
  price   numeric,
  active  boolean not null default true
);

create table if not exists public.groups (
  id          bigserial primary key,
  course      text not null,
  name        text not null,           -- e.g. Round 41
  location    text,                    -- e.g. Nasr City / Online
  schedule    text,                    -- e.g. Friday 5 PM
  mode        text,                    -- Offline / Online
  start_date  date,
  capacity    int,
  active      boolean not null default true,
  created_at  timestamptz not null default now()
);

create table if not exists public.leads (
  id              uuid primary key default gen_random_uuid(),
  name            text not null default 'Unknown',
  phone           text not null,
  city            text,
  course          text,
  platform        text,
  status          text not null default 'New',
  interest_group  text,
  qualified       boolean,
  agent_id        uuid references public.profiles(id) on delete set null,
  group_id        bigint references public.groups(id) on delete set null,
  follow_up       date,
  assigned_at     timestamptz,
  last_call_at    timestamptz,
  calls_count     int not null default 0,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists leads_phone_idx   on public.leads(phone);
create index if not exists leads_agent_idx   on public.leads(agent_id);
create index if not exists leads_created_idx on public.leads(created_at desc);
create index if not exists leads_status_idx  on public.leads(status);

-- every step in a client's life: created, assigned, call, reassigned, reserved, group_joined, edited
create table if not exists public.lead_events (
  id       bigserial primary key,
  lead_id  uuid not null references public.leads(id) on delete cascade,
  type     text not null,
  status   text,
  comment  text,
  data     jsonb,
  by       uuid references public.profiles(id) on delete set null,
  at       timestamptz not null default now()
);
create index if not exists lead_events_lead_idx on public.lead_events(lead_id, at);
create index if not exists lead_events_at_idx   on public.lead_events(at desc);
create index if not exists lead_events_by_idx   on public.lead_events(by, at);

create table if not exists public.reservations (
  id          bigserial primary key,
  code        text unique not null,
  lead_id     uuid references public.leads(id) on delete set null,
  client_name text,
  phone       text,
  agent_id    uuid references public.profiles(id) on delete set null,
  course      text,
  group_id    bigint references public.groups(id) on delete set null,
  attendance  text,                    -- Online / Offline
  price       numeric,                 -- course price at the time of booking
  amount      numeric not null default 0,  -- net paid (payments minus refunds), kept up to date by trigger
  refunded    numeric not null default 0,
  payment     text,                    -- Deposit / Full
  method      text,                    -- Cash / Instapay / Wallet / Card / Bank transfer
  status      text not null default 'Active',
  res_date    date not null default current_date,
  notes       text,
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists reservations_date_idx on public.reservations(res_date desc);

create table if not exists public.daily_reports (
  id              bigserial primary key,
  agent_id        uuid not null references public.profiles(id) on delete cascade,
  report_date     date not null,
  received        int not null default 0,
  no_answer       int not null default 0,
  want_wp         int not null default 0,
  max_twice       boolean not null default true,
  qualified       int not null default 0,
  not_qualified   int not null default 0,
  governorates    text[] not null default '{}',
  cases           text,
  reservations    int not null default 0,
  res_lead_dates  text,
  checklist       jsonb not null default '{}'::jsonb,
  checklist_items jsonb,
  notes           text,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (agent_id, report_date)
);

create table if not exists public.interns (
  id             bigserial primary key,
  name           text not null,
  phone          text,
  lead_id        uuid references public.leads(id) on delete set null,
  course         text,
  round          text,
  portfolio      text,
  status         text not null default 'pending' check (status in ('pending','accepted','rejected')),
  decision_note  text,
  decided_at     timestamptz,
  agent_id       uuid references public.profiles(id) on delete set null,
  notes          text,
  created_by     uuid references public.profiles(id) on delete set null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

create table if not exists public.intern_interviews (
  id           bigserial primary key,
  intern_id    bigint not null references public.interns(id) on delete cascade,
  date         date not null default current_date,
  interviewer  text,
  result       text not null check (result in ('passed','again','noshow','failed')),
  comment      text,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now()
);

-- one row per person per day: leave, violation or note (the shifts & deductions sheet)
create table if not exists public.staff_log (
  id          bigserial primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  day         date not null,
  kind        text not null check (kind in ('leave','violation','note')),
  type        text not null,
  note        text,
  deduction   numeric not null default 0,   -- in days of salary
  created_by  uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists staff_log_day_idx on public.staff_log(day, user_id);

-- payments and refunds on a reservation
create table if not exists public.reservation_payments (
  id              bigserial primary key,
  reservation_id  bigint not null references public.reservations(id) on delete cascade,
  kind            text not null check (kind in ('payment','refund')),
  amount          numeric not null check (amount > 0),
  method          text,
  refund_reason   text,                  -- overpaid / cancelled / other
  refund_why      text,                  -- why the client asked for the refund
  refund_phone    text,                  -- wallet / InstaPay / account number the money goes back to
  refund_name     text,                  -- name registered on that number
  note            text,
  pay_date        date not null default current_date,
  by              uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now()
);
create index if not exists res_pay_idx on public.reservation_payments(reservation_id);

create or replace function public.recalc_reservation() returns trigger
language plpgsql security definer set search_path = public as $$
declare rid bigint := coalesce(new.reservation_id, old.reservation_id);
begin
  update reservations r set
    amount   = coalesce((select sum(case when kind='payment' then amount else -amount end) from reservation_payments where reservation_id = rid), 0),
    refunded = coalesce((select sum(amount) from reservation_payments where reservation_id = rid and kind = 'refund'), 0)
  where r.id = rid;
  return null;
end $$;
drop trigger if exists res_pay_recalc on public.reservation_payments;
create trigger res_pay_recalc after insert or update or delete on public.reservation_payments
  for each row execute function public.recalc_reservation();

-- ---------- helper functions (security definer: they read profiles without RLS) ----------
create or replace function public.me_active() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where id = auth.uid() and active);
$$;

create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from profiles where id = auth.uid() and active;
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role = 'admin' from profiles where id = auth.uid() and active), false);
$$;

create or replace function public.is_manager() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select role in ('admin','tl') from profiles where id = auth.uid() and active), false);
$$;

-- can the signed-in person see work that belongs to agent a?
create or replace function public.can_see_agent(a uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select public.me_active() and (
    public.is_admin()
    or a = auth.uid()
    or (public.my_role() = 'tl' and exists(select 1 from profiles p where p.id = a and p.tl_id = auth.uid()))
  );
$$;

create or replace function public.can_see_lead(l uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from leads where id = l and public.can_see_agent(agent_id));
$$;

-- ---------- row level security ----------
alter table public.profiles          enable row level security;
alter table public.settings          enable row level security;
alter table public.courses           enable row level security;
alter table public.groups            enable row level security;
alter table public.leads             enable row level security;
alter table public.lead_events       enable row level security;
alter table public.reservations      enable row level security;
alter table public.daily_reports     enable row level security;
alter table public.interns           enable row level security;
alter table public.intern_interviews enable row level security;
alter table public.staff_log         enable row level security;
alter table public.reservation_payments enable row level security;

-- profiles: active people see the team list; only admins change it
create policy profiles_select on public.profiles for select using (public.me_active() or id = auth.uid());
create policy profiles_insert on public.profiles for insert with check (public.is_admin());
create policy profiles_update on public.profiles for update using (public.is_admin()) with check (public.is_admin());
create policy profiles_delete on public.profiles for delete using (public.is_admin());

-- reference data
create policy settings_select on public.settings for select using (public.me_active());
create policy settings_write  on public.settings for all using (public.is_admin()) with check (public.is_admin());
create policy courses_select  on public.courses  for select using (public.me_active());
create policy courses_write   on public.courses  for all using (public.is_admin()) with check (public.is_admin());
create policy groups_select   on public.groups   for select using (public.me_active());
create policy groups_write    on public.groups   for all using (public.is_manager()) with check (public.is_manager());

-- leads: agents see their own, team leaders their team, admins everything
create policy leads_select on public.leads for select using (public.can_see_agent(agent_id));
create policy leads_insert on public.leads for insert with check (public.is_manager() and (agent_id is null and public.is_admin() or public.can_see_agent(agent_id)));
create policy leads_update on public.leads for update using (public.can_see_agent(agent_id)) with check (public.can_see_agent(agent_id) or public.is_admin());
create policy leads_delete on public.leads for delete using (public.is_admin());

create policy events_select on public.lead_events for select using (public.can_see_lead(lead_id));
create policy events_insert on public.lead_events for insert with check (public.me_active() and by = auth.uid() and public.can_see_lead(lead_id));
create policy events_delete on public.lead_events for delete using (public.is_admin());

create policy res_select on public.reservations for select using (public.can_see_agent(agent_id));
create policy res_insert on public.reservations for insert with check (public.me_active() and public.can_see_agent(agent_id));
create policy res_update on public.reservations for update using (public.can_see_agent(agent_id)) with check (public.can_see_agent(agent_id));
create policy res_delete on public.reservations for delete using (public.is_admin());

create policy rep_select on public.daily_reports for select using (public.can_see_agent(agent_id));
create policy rep_insert on public.daily_reports for insert with check (public.me_active() and (agent_id = auth.uid() or public.is_admin()));
create policy rep_update on public.daily_reports for update using (agent_id = auth.uid() and public.me_active() or public.is_admin());
create policy rep_delete on public.daily_reports for delete using (public.is_admin());

create policy interns_all    on public.interns           for all using (public.is_manager()) with check (public.is_manager());
create policy interviews_all on public.intern_interviews for all using (public.is_manager()) with check (public.is_manager());

create policy log_select on public.staff_log for select using (public.is_admin() or user_id = auth.uid() or (public.my_role() = 'tl' and public.can_see_agent(user_id)));
create policy log_write  on public.staff_log for all using (public.is_manager() and public.can_see_agent(user_id)) with check (public.is_manager() and public.can_see_agent(user_id));

create or replace function public.can_see_reservation(r bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from reservations where id = r and public.can_see_agent(agent_id));
$$;
create policy pay_select on public.reservation_payments for select using (public.can_see_reservation(reservation_id));
create policy pay_insert on public.reservation_payments for insert with check (
  public.me_active() and by = auth.uid() and public.can_see_reservation(reservation_id));
create policy pay_delete on public.reservation_payments for delete using (public.is_admin());

-- ---------- admin functions ----------
-- is there an admin yet? (the login page asks this to offer first-time setup)
create or replace function public.has_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from profiles where role = 'admin');
$$;
grant execute on function public.has_admin() to anon, authenticated;

-- the very first account becomes the admin; refused once an admin exists
create or replace function public.claim_first_admin(p_name text, p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if exists(select 1 from profiles where role = 'admin') then raise exception 'an admin already exists'; end if;
  insert into profiles(id, name, email, phone, role)
  select auth.uid(), p_name, u.email, p_phone, 'admin' from auth.users u where u.id = auth.uid();
end $$;
grant execute on function public.claim_first_admin(text, text) to authenticated;

-- confirm a new account's email so it can sign in straight away
create or replace function public.admin_confirm_user(p_user uuid) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  update auth.users set email_confirmed_at = coalesce(email_confirmed_at, now()) where id = p_user;
end $$;
grant execute on function public.admin_confirm_user(uuid) to authenticated;

-- set a new password for someone (admin only)
create or replace function public.admin_set_password(p_user uuid, p_password text) returns void
language plpgsql security definer set search_path = public, extensions, auth as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  if length(p_password) < 8 then raise exception 'password must be at least 8 characters'; end if;
  update auth.users set encrypted_password = extensions.crypt(p_password, extensions.gen_salt('bf')), updated_at = now() where id = p_user;
end $$;
grant execute on function public.admin_set_password(uuid, text) to authenticated;

-- activate / deactivate an account: blocks sign-in and closes the account on that date
create or replace function public.admin_set_active(p_user uuid, p_active boolean, p_date date default current_date) returns void
language plpgsql security definer set search_path = public, auth as $$
begin
  if not public.is_admin() then raise exception 'admins only'; end if;
  if p_user = auth.uid() and not p_active then raise exception 'you cannot deactivate yourself'; end if;
  update profiles set active = p_active,
    end_date = case when p_active then null else coalesce(p_date, current_date) end
  where id = p_user;
  update auth.users set banned_until = case when p_active then null else 'infinity'::timestamptz end where id = p_user;
  if not p_active then delete from auth.sessions where user_id = p_user; end if;
end $$;
grant execute on function public.admin_set_active(uuid, boolean, date) to authenticated;

-- days each person was active (logged a call or sent a report), Cairo time — for the attendance table
create or replace function public.activity_days(p_from date, p_to date)
returns table(user_id uuid, day date, calls int)
language sql stable security definer set search_path = public as $$
  select x.user_id, x.day, sum(x.calls)::int from (
    select e.by as user_id, (e.at at time zone 'Africa/Cairo')::date as day, count(*) as calls
    from lead_events e
    where e.type = 'call' and e.at >= (p_from::timestamp at time zone 'Africa/Cairo')
      and e.at < ((p_to + 1)::timestamp at time zone 'Africa/Cairo')
    group by 1, 2
    union all
    select r.agent_id, r.report_date, 0 from daily_reports r where r.report_date between p_from and p_to
  ) x
  where (public.is_manager() and public.can_see_agent(x.user_id)) or x.user_id = auth.uid()
  group by 1, 2;
$$;
grant execute on function public.activity_days(date, date) to authenticated;

-- ---------- API access (row level security above still decides what each person sees) ----------
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- ---------- starting data ----------
insert into public.courses(name, price) values
  ('Marketing Course', 6000), ('Graphic Empire', 5000), ('PR Course', 9500), ('Video Editing Course', 8000),
  ('Business & Finance', null), ('Business & Finance (English V)', null), ('Graphic AI', null), ('Story Land', 4500), ('Young Director', 6500)
on conflict (name) do nothing;

insert into public.settings(key, value) values
  ('platforms', '["Instagram","Facebook","TikTok","WhatsApp","Website"]'),
  ('weekly_off', '[5]'),
  ('report_deadline', '"23:00"'),
  ('log_types', '[{"key":"exam_leave","label":"Exam leave","kind":"leave","deduct":0},{"key":"annual_leave","label":"Annual leave","kind":"leave","deduct":0},{"key":"sick_leave","label":"Sick leave","kind":"leave","deduct":0},{"key":"personal_leave","label":"Personal / occasion","kind":"leave","deduct":0},{"key":"unpaid_leave","label":"Unpaid leave","kind":"leave","deduct":1},{"key":"absence","label":"Absent without notice","kind":"leave","deduct":1},{"key":"late_report","label":"Late report","kind":"violation","deduct":0.25},{"key":"no_report","label":"No report","kind":"violation","deduct":0.5},{"key":"one_story","label":"Posted only one story","kind":"violation","deduct":0.25},{"key":"unlogged_call","label":"Call not logged","kind":"violation","deduct":0.25},{"key":"backlog","label":"Piled-up calls","kind":"violation","deduct":0.5},{"key":"no_followup","label":"No follow-up","kind":"violation","deduct":0.5},{"key":"no_voice","label":"No WhatsApp voice note","kind":"violation","deduct":0.25},{"key":"quality","label":"Quality issue","kind":"violation","deduct":0.5},{"key":"missed_meeting","label":"Missed meeting","kind":"violation","deduct":0.5},{"key":"other","label":"Other","kind":"violation","deduct":0}]'),
  ('checklist', '["فولو اب مع كل حالة لوحدها","نقسم الناس حسب الاهتمام: راوند، سيلز ستيشن، مهتمين، حاجزين","تسجيل الاسم بالتاريخ","نبعت Voice Note للناس اللي طلبوا التفاصيل وما ردوش","تحديث شيت الكولز بالحجوزات بأننا هنغير done ل حجز","تنزيل استوريز كل يوم حسب كل فترة بكلم ناس شكلها ايه","بنرد ع كل الناس حتي اللي حاجزين ومتابعين معاهم","بنبعت التفاصيل كلها تاني بعد الكول ع واتساب","مفيش كولز متراكمة","حاطين كل الابديت ف الشيت"]')
on conflict (key) do nothing;

-- branding shown on the login page
create policy settings_brand_public on public.settings for select to anon, authenticated using (key = 'brand');
grant select on public.settings to anon;
insert into public.settings(key, value) values ('brand', '{"name":"Sales Department","sub":"Adham Hossam","logo":""}') on conflict (key) do nothing;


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
-- update 6: follow-ups and call-backs at a set time (same day allowed)
alter table public.leads add column if not exists follow_up_at timestamptz;
create index if not exists leads_follow_up_at_idx on public.leads (agent_id, follow_up_at) where follow_up_at is not null;
-- update 7: a group can belong to any course (rounds are shared)
alter table public.groups alter column course drop not null;
-- why a client was not interested
alter table public.leads add column if not exists lost_reason text;
-- update 8: seats per group are counted from the round sheet; a full group takes no new bookings
-- seats taken = students in the group who are still in the round (Active, Deferred in, Later start)
create or replace function public.group_taken(gid bigint) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.round_entries
   where group_id = gid and status in ('Active','Deferred in','Later start') $$;
create or replace function public.group_seats() returns table(group_id bigint, taken int)
language sql stable security definer set search_path = public as $$
  select e.group_id, count(*)::int from public.round_entries e
   where e.group_id is not null and e.status in ('Active','Deferred in','Later start') group by e.group_id $$;
grant execute on function public.group_taken(bigint) to authenticated;
grant execute on function public.group_seats() to authenticated;

create or replace function public.check_group_full() returns trigger
language plpgsql security definer set search_path = public as $$
declare cap int; taken int;
begin
  if new.group_id is null or new.status in ('Cancelled','Refunded') then return new; end if;
  if tg_op = 'UPDATE' and old.group_id is not distinct from new.group_id then return new; end if;
  select capacity into cap from public.groups where id = new.group_id;
  if cap is null then return new; end if;
  taken := public.group_taken(new.group_id);
  if taken >= cap then
    raise exception 'This group is full (% of % seats taken). Pick another group or put the client in the round without a group.', taken, cap;
  end if;
  return new;
end $$;
drop trigger if exists reservations_group_full on public.reservations;
create trigger reservations_group_full before insert or update of group_id on public.reservations
  for each row execute function public.check_group_full();

-- keep the group the rounds team picked when the reservation has no group yet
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
    round_id = excluded.round_id,
    group_id = case when excluded.group_id is not null then excluded.group_id
                    when public.round_entries.round_id = excluded.round_id then public.round_entries.group_id
                    else null end,
    name = excluded.name, phone = excluded.phone,
    deposit = excluded.deposit, received_on = excluded.received_on, agent = excluded.agent,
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
-- update 9: a deferral done in Rounds is not undone by later reservation edits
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
    return new;
  end if;
  -- the round / group only changes when sales changes it; otherwise a deferral done in Rounds stays
  moved := tg_op = 'INSERT' or old.group_id is distinct from new.group_id or old.round_name is distinct from new.round_name;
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
  values (rid, new.id, gid, to_char(new.res_date, 'FMDD/FMMM'), new.code, new.client_name, new.phone, new.amount,
          nullif(trim(coalesce(new.method,'') || ' ' || coalesce(new.paid_to,'')), ''), ag, loc,
          nullif(trim(coalesce(new.plan,'') || ' ' || coalesce(new.price::text,'')), ''), new.notes, new.email,
          case when new.status in ('Cancelled','Refunded') then 'Withdrawn' else 'Active' end, 'system')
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
    status = case when new.status in ('Cancelled','Refunded') then 'Withdrawn' else public.round_entries.status end,
    updated_at = now();
  return new;
end $$;
-- update 10: "Later start" students moved on to a later round, so they don't take a seat
create or replace function public.group_taken(gid bigint) returns int
language sql stable security definer set search_path = public as $$
  select count(*)::int from public.round_entries
   where group_id = gid and status in ('Active','Deferred in') $$;
create or replace function public.group_seats() returns table(group_id bigint, taken int)
language sql stable security definer set search_path = public as $$
  select e.group_id, count(*)::int from public.round_entries e
   where e.group_id is not null and e.status in ('Active','Deferred in') group by e.group_id $$;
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
-- update-12: every reservation saved in the system lands in a round automatically, with its booking date (d/m/yyyy).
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
          case when new.status in ('Cancelled','Refunded') then 'Withdrawn' else 'Active' end, 'system')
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
    status = case when new.status in ('Cancelled','Refunded') then 'Withdrawn' else public.round_entries.status end,
    updated_at = now();
  return new;
end $$;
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
-- update-14: the 'newest open round' fallback only applies when a reservation is created, not on later edits.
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
    -- no round picked: only a NEW booking goes to the newest open round (place not chosen yet); edits never move it
    if tg_op <> 'INSERT' then return new; end if;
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
-- update-15: any active user can add a new client. Agents only on themselves; managers keep the existing rule.
drop policy if exists leads_insert_own on public.leads;
create policy leads_insert_own on public.leads for insert
  with check (public.me_active() and agent_id = auth.uid());
-- who already has this number (agents cannot see other agents' leads, so ask the database)
create or replace function public.lead_phone_owner(p text)
returns table(agent text, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select coalesce(pr.name,'Unassigned'), l.status, l.created_at
    from public.leads l left join public.profiles pr on pr.id = l.agent_id
   where public.me_active()
     and length(regexp_replace(coalesce(p,''),'\D','','g')) >= 9
     and right(regexp_replace(l.phone,'\D','','g'),10) = right(regexp_replace(p,'\D','','g'),10)
   order by l.created_at limit 3
$$;
grant execute on function public.lead_phone_owner(text) to authenticated;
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
-- update-16b: let logged-in users read these tables (row rules still apply)
grant select on public.round_entry_log to authenticated;
grant select on public.backup_snapshots to authenticated;
-- update-17: cash + installments prices per course, time-limited offers, and the price used on each reservation
alter table public.courses add column if not exists cash_price numeric;
alter table public.courses add column if not exists inst_price numeric;
update public.courses set cash_price = price where cash_price is null and price is not null;

create table if not exists public.course_offers (
  id          bigserial primary key,
  course      text not null,
  title       text,
  cash_price  numeric,
  inst_price  numeric,
  starts      date not null,
  ends        date,                      -- empty = until stopped
  active      boolean not null default true,
  note        text,
  created_by  uuid,
  created_at  timestamptz not null default now()
);
create index if not exists course_offers_course on public.course_offers(course, starts);
alter table public.course_offers enable row level security;
drop policy if exists offers_select on public.course_offers;
drop policy if exists offers_write  on public.course_offers;
create policy offers_select on public.course_offers for select using (public.me_active());
create policy offers_write  on public.course_offers for all using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.course_offers to authenticated;
grant usage, select on sequence public.course_offers_id_seq to authenticated;

alter table public.reservations add column if not exists offer_id bigint references public.course_offers(id) on delete set null;

-- update-18: transfer screenshots (payment proof) on reservations and on round payments (installments / the rest of the price)

-- 1) a private place for the screenshots (images or PDF, up to 10 MB each)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('payment-proofs', 'payment-proofs', false, 10485760,
        array['image/png','image/jpeg','image/webp','image/heic','image/heif','image/gif','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists proofs_insert on storage.objects;
drop policy if exists proofs_select on storage.objects;
drop policy if exists proofs_delete on storage.objects;
create policy proofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and public.me_active());
create policy proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and public.me_active());
create policy proofs_delete on storage.objects for delete to authenticated
  using (bucket_id = 'payment-proofs' and public.is_admin());

-- 2) the screenshot of each reservation payment / refund
alter table public.reservation_payments add column if not exists proof_path text;
-- a screenshot can be attached later; nothing else on a payment can be edited
drop policy if exists pay_update on public.reservation_payments;
create policy pay_update on public.reservation_payments for update using (public.can_see_reservation(reservation_id)) with check (public.can_see_reservation(reservation_id));
revoke update on public.reservation_payments from authenticated;
grant update (proof_path) on public.reservation_payments to authenticated;

-- 3) payments made after booking, recorded on the round sheet (installments, the rest of the price, ...)
create table if not exists public.round_payments (
  id          bigserial primary key,
  entry_id    bigint not null references public.round_entries(id) on delete cascade,
  kind        text not null default 'installment',   -- installment / remaining / full / other
  amount      numeric not null check (amount > 0),
  method      text,                                   -- InstaPay / Wallet / Cash / ...
  received_on text,                                   -- the number / account the money went to
  pay_date    date not null default current_date,
  proof_path  text,
  note        text,
  by          uuid references public.profiles(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists round_payments_entry on public.round_payments(entry_id);
alter table public.round_payments enable row level security;
drop policy if exists rpay_select on public.round_payments;
drop policy if exists rpay_insert on public.round_payments;
drop policy if exists rpay_update on public.round_payments;
drop policy if exists rpay_delete on public.round_payments;
create policy rpay_select on public.round_payments for select using (public.has_rounds());
create policy rpay_insert on public.round_payments for insert with check (public.has_rounds());
create policy rpay_update on public.round_payments for update using (public.has_rounds()) with check (public.has_rounds());
create policy rpay_delete on public.round_payments for delete using (public.is_admin());
grant select, insert, delete on public.round_payments to authenticated;
grant update (proof_path) on public.round_payments to authenticated;   -- only the screenshot can be added later
grant usage, select on sequence public.round_payments_id_seq to authenticated;

-- 4) screenshot of the deposit for rows that came from the sheets
alter table public.round_entries add column if not exists deposit_proof text;

-- 5) include the new tables in the daily backup
create or replace function public.take_backup() returns int
language plpgsql security definer set search_path = public as $$
declare t text; d date := (now() at time zone 'Africa/Cairo')::date; n int := 0; c int;
begin
  -- cron runs with no user; from the app only an admin may run it
  if auth.uid() is not null and not public.is_admin() then raise exception 'Only an admin can run a backup'; end if;
  foreach t in array array['profiles','settings','courses','groups','leads','lead_events','reservations','reservation_payments',
                            'rounds','round_entries','round_entry_log','daily_reports','manager_reports','interns','intern_interviews','staff_log','course_offers','round_payments'] loop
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
-- update-20: mentors upload the transfer screenshots of their students:
--   Installments → 3 slots (installment 1 / 2 / 3), Cash → 1 slot. The plan can be switched any time.

-- 1) the payment plan of each student in a round (null = not chosen yet → guessed from the Plan text)
alter table public.round_entries add column if not exists pay_plan text check (pay_plan in ('cash','inst'));

-- 2) round payments can now be a screenshot slot; the amount is optional for those
alter table public.round_payments alter column amount drop not null;
alter table public.round_payments drop constraint if exists round_payments_amount_check;
alter table public.round_payments add constraint round_payments_amount_check check (amount is null or amount > 0);
alter table public.round_payments drop constraint if exists round_payments_kind_check;
alter table public.round_payments add constraint round_payments_kind_check check (kind in ('installment','remaining','full','other','inst1','inst2','inst3','cash'));
create unique index if not exists round_payments_slot on public.round_payments(entry_id, kind) where kind in ('inst1','inst2','inst3','cash');

-- 3) screenshots uploaded by mentors live under mentor/ in the same private bucket
create or replace function public.is_mentor_any() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and role in ('mentor','mentor_tl') from public.profiles where id = auth.uid()), false);
$$;
grant execute on function public.is_mentor_any() to authenticated;
drop policy if exists proofs_insert on storage.objects;
drop policy if exists proofs_select on storage.objects;
create policy proofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and (public.is_sales_staff() or (public.is_mentor_any() and name like 'mentor/%')));
create policy proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and (public.is_sales_staff() or (public.is_mentor_any() and name like 'mentor/%')));

-- 4) the plan and the filled slots of every student in a group (for mentors and the team)
create or replace function public.guess_pay_plan(p text) returns text language sql immutable as $$
  select case when p ~* '(قسط|اقساط|أقساط|install)' then 'inst' when p ~* '(كاش|cash|full)' then 'cash' end;
$$;

create or replace function public.mentor_group_pay(p_group bigint)
returns table(entry_id bigint, pay_plan text, plan_guess text, slots jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_mentor_group(p_group) then raise exception 'You don''t have access to this group'; end if;
  return query
    select e.id, e.pay_plan, public.guess_pay_plan(e.plan),
           coalesce((select jsonb_object_agg(p.kind, jsonb_build_object('id', p.id, 'proof', p.proof_path, 'amount', p.amount, 'date', p.pay_date,
                                                                          'by', (select name from public.profiles where id = p.by)))
                       from public.round_payments p where p.entry_id = e.id and p.kind in ('inst1','inst2','inst3','cash')), '{}'::jsonb)
      from public.round_entries e where e.group_id = p_group;
end $$;
grant execute on function public.mentor_group_pay(bigint) to authenticated;

-- 5) switch a student between Cash and Installments
create or replace function public.mentor_set_plan(p_entry bigint, p_plan text) returns void
language plpgsql security definer set search_path = public as $$
declare g bigint;
begin
  select group_id into g from public.round_entries where id = p_entry;
  if g is null or not public.can_mentor_group(g) then raise exception 'You don''t have access to this student'; end if;
  if p_plan not in ('cash','inst') then raise exception 'Choose Cash or Installments'; end if;
  update public.round_entries set pay_plan = p_plan where id = p_entry;
end $$;
grant execute on function public.mentor_set_plan(bigint, text) to authenticated;

-- 6) put a screenshot in a slot (replaces the one there before)
create or replace function public.mentor_add_proof(p_entry bigint, p_kind text, p_path text, p_amount numeric default null, p_date date default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare g bigint; rid bigint;
begin
  select group_id into g from public.round_entries where id = p_entry;
  if g is null or not public.can_mentor_group(g) then raise exception 'You don''t have access to this student'; end if;
  if p_kind not in ('inst1','inst2','inst3','cash') then raise exception 'Unknown slot'; end if;
  if p_path is null or p_path = '' then raise exception 'Upload the screenshot first'; end if;
  if p_amount is not null and p_amount <= 0 then raise exception 'The amount must be more than 0'; end if;
  insert into public.round_payments(entry_id, kind, amount, pay_date, proof_path, by, note)
  values (p_entry, p_kind, p_amount, coalesce(p_date, (now() at time zone 'Africa/Cairo')::date), p_path, auth.uid(), 'Uploaded from the Mentors page')
  on conflict (entry_id, kind) where kind in ('inst1','inst2','inst3','cash')
  do update set proof_path = excluded.proof_path, amount = coalesce(excluded.amount, public.round_payments.amount),
                pay_date = excluded.pay_date, by = excluded.by
  returning id into rid;
  return rid;
end $$;
grant execute on function public.mentor_add_proof(bigint, text, text, numeric, date) to authenticated;
-- update-21: due dates for installments, the Team Leader Mentor marks students withdrawn / deferred (with the reason), and a Finance view

-- 1) why / when / who changed the status, and the due date of each installment
alter table public.round_entries add column if not exists status_reason text;
alter table public.round_entries add column if not exists status_set_at timestamptz;
alter table public.round_entries add column if not exists status_set_by uuid references public.profiles(id) on delete set null;
alter table public.round_entries add column if not exists inst_due jsonb not null default '{}'::jsonb;

-- the reason shows in the updates of the group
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
  foreach f in array array['status','location','group_id','name','phone','agent','deposit','plan','notes','booked_on','received_on','email','status_reason'] loop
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

create or replace function public.mentor_group_updates(p_group bigint, p_limit int default 300)
returns table(at timestamptz, action text, person text, phone text, changes jsonb, by_name text, round_name text, left_group boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_mentor_group(p_group) then raise exception 'You don''t have access to this group'; end if;
  return query
    select l.at, l.action, l.person, l.phone,
           (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(coalesce(l.changes, '{}'::jsonb)) x(k, v)
             where k in ('status','status_reason','location','group_id','name','phone','email','round')),
           l.by_name, l.round_name, (l.old_group_id = p_group and l.group_id is distinct from p_group)
      from public.round_entry_log l
     where l.group_id = p_group or l.old_group_id = p_group
     order by l.at desc
     limit greatest(1, least(p_limit, 1000));
end $$;

-- 2) the Team Leader Mentor (and admin / rounds team) can mark a student withdrawn (red) or deferred (orange), or bring them back
create or replace function public.mentor_set_status(p_entry bigint, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare g bigint;
begin
  select group_id into g from public.round_entries where id = p_entry;
  if g is null or not public.can_mentor_group(g) or not (public.is_admin() or public.has_rounds() or public.is_mentor_tl()) then
    raise exception 'Only the Team Leader Mentor can change the status';
  end if;
  if p_status not in ('Withdrawn','Deferred out','Active') then raise exception 'Choose Withdrawn, Deferred or Active'; end if;
  if p_status <> 'Active' and coalesce(trim(p_reason), '') = '' then raise exception 'Write the reason'; end if;
  update public.round_entries
     set status = p_status, status_reason = nullif(trim(coalesce(p_reason, '')), ''), status_set_at = now(), status_set_by = auth.uid()
   where id = p_entry;
end $$;
grant execute on function public.mentor_set_status(bigint, text, text) to authenticated;

-- 3) due date of an installment (empty date = remove it)
create or replace function public.mentor_set_due(p_entry bigint, p_kind text, p_date date) returns void
language plpgsql security definer set search_path = public as $$
declare g bigint;
begin
  select group_id into g from public.round_entries where id = p_entry;
  if g is null or not public.can_mentor_group(g) then raise exception 'You don''t have access to this student'; end if;
  if p_kind not in ('inst1','inst2','inst3','cash') then raise exception 'Unknown slot'; end if;
  update public.round_entries
     set inst_due = case when p_date is null then inst_due - p_kind else inst_due || jsonb_build_object(p_kind, p_date) end
   where id = p_entry;
end $$;
grant execute on function public.mentor_set_due(bigint, text, date) to authenticated;

-- 4) the group page now also gets the due dates and the reason of the status
drop function if exists public.mentor_group_pay(bigint);
create function public.mentor_group_pay(p_group bigint)
returns table(entry_id bigint, pay_plan text, plan_guess text, slots jsonb, inst_due jsonb, status_reason text, status_set_at timestamptz, status_by text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_mentor_group(p_group) then raise exception 'You don''t have access to this group'; end if;
  return query
    select e.id, e.pay_plan, public.guess_pay_plan(e.plan),
           coalesce((select jsonb_object_agg(p.kind, jsonb_build_object('id', p.id, 'proof', p.proof_path, 'amount', p.amount, 'date', p.pay_date,
                                                                          'by', (select name from public.profiles where id = p.by)))
                       from public.round_payments p where p.entry_id = e.id and p.kind in ('inst1','inst2','inst3','cash')), '{}'::jsonb),
           e.inst_due, e.status_reason, e.status_set_at, (select name from public.profiles where id = e.status_set_by)
      from public.round_entries e where e.group_id = p_group;
end $$;
grant execute on function public.mentor_group_pay(bigint) to authenticated;

-- 5) Finance: every student of every group with their payments, for the Team Leader Mentor / admin / rounds team
create or replace function public.mentor_finance()
returns table(entry_id bigint, group_id bigint, round_name text, name text, phone text, status text, pay_plan text, plan_guess text, plan text,
              slots jsonb, inst_due jsonb, status_reason text, status_set_at timestamptz, status_by text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.me_active() and (public.is_admin() or public.has_rounds() or public.is_mentor_tl())) then
    raise exception 'Finance is for the Team Leader Mentor and the admin';
  end if;
  return query
    select e.id, e.group_id, r.name, e.name, e.phone, e.status, e.pay_plan, public.guess_pay_plan(e.plan), e.plan,
           coalesce((select jsonb_object_agg(p.kind, jsonb_build_object('amount', p.amount, 'date', p.pay_date, 'proof', p.proof_path))
                       from public.round_payments p where p.entry_id = e.id and p.kind in ('inst1','inst2','inst3','cash')), '{}'::jsonb),
           e.inst_due, e.status_reason, e.status_set_at, (select pr.name from public.profiles pr where pr.id = e.status_set_by)
      from public.round_entries e left join public.rounds r on r.id = e.round_id
     where e.group_id is not null;
end $$;
grant execute on function public.mentor_finance() to authenticated;
