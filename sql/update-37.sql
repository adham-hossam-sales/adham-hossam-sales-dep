-- update-37 (applied 10/12): dates default to the Cairo day, not the UTC day.
-- current_date is UTC, so anything saved between 00:00 and 02:00 Cairo got yesterday's date (a booking at 00:05 on 10/12
-- was dated 9/12 and did not show under "Today"). Fixed the defaults and the rows that got the UTC date.
alter table public.reservations alter column res_date set default ((now() at time zone 'Africa/Cairo')::date);
alter table public.reservation_payments alter column pay_date set default ((now() at time zone 'Africa/Cairo')::date);
alter table public.intern_interviews alter column date set default ((now() at time zone 'Africa/Cairo')::date);
alter table public.profiles alter column start_date set default ((now() at time zone 'Africa/Cairo')::date);
alter table public.round_payments alter column pay_date set default ((now() at time zone 'Africa/Cairo')::date);
update reservations set res_date=(created_at at time zone 'Africa/Cairo')::date where res_date <> (created_at at time zone 'Africa/Cairo')::date and res_date = (created_at at time zone 'UTC')::date;
update reservation_payments p set pay_date=(p.created_at at time zone 'Africa/Cairo')::date where p.pay_date <> (p.created_at at time zone 'Africa/Cairo')::date and p.pay_date = (p.created_at at time zone 'UTC')::date;
