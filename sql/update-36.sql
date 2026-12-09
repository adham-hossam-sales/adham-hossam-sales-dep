-- update-36 (applied 9/12): the mentors' request link has two more kinds and a "difference to pay" amount.
--   remove = left / taken out of the group, no refund;  hold = not decided yet.
alter table public.round_requests drop constraint round_requests_kind_check;
alter table public.round_requests add constraint round_requests_kind_check check (kind = any (array['defer','withdraw','transfer','remove','hold']));
alter table public.round_requests add column if not exists extra_due numeric;
-- rr_submit patched in place: accepts 'remove' and 'hold', and stores p->>'extra_due' (digits only) in extra_due.
