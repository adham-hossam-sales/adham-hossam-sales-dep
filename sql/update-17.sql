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
