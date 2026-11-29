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
