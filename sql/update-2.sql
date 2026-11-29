-- Sales Desk update 2: refund details (who and where the money goes back to, and why)
alter table public.reservation_payments add column if not exists refund_why text;
alter table public.reservation_payments add column if not exists refund_phone text;
alter table public.reservation_payments add column if not exists refund_name text;
