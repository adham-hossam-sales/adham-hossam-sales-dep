-- Sales Desk update 1: groups page + refunds for everyone
-- Paste into Supabase → SQL Editor → Run. Safe to run more than once; it changes no existing data.

alter table public.groups add column if not exists schedule text;
alter table public.groups add column if not exists mode text;

drop policy if exists pay_insert on public.reservation_payments;
create policy pay_insert on public.reservation_payments for insert with check (
  public.me_active() and by = auth.uid() and public.can_see_reservation(reservation_id));
