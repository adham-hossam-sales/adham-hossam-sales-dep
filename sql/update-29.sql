-- update-29: Asser's daily report, sent automatically every night at 11:55 PM Cairo (no laptop needed).
-- The database works out the numbers and posts them to the "Asser Daily Report" Apps Script web app,
-- which adds today's InstantDM sheet counts, writes the report and sends it to Asser on Telegram.
-- Read-only on sales data: these functions only read. The web app URL lives in app_secrets (key 'asser_report_url').

-- 1) The numbers for one day (reservations by reservation date, leads given out that day, daily reports sent).
create or replace function public.asser_report_data(p_day date default (now() at time zone 'Africa/Cairo')::date)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'day', to_char(p_day, 'YYYY-MM-DD'),
    'res', coalesce((select jsonb_agg(x) from (
        select coalesce(p.name, '?') ag,
               coalesce(r.course, '?') course,
               coalesce(nullif(split_part(coalesce(g.name, r.round_name, ''), ' · ', 1), ''), '?') rnd,
               coalesce(to_char((l.created_at at time zone 'Africa/Cairo')::date, 'DD/MM'), '') ld,
               count(*) n
        from reservations r
        left join profiles p on p.id = r.agent_id
        left join groups g on g.id = r.group_id
        left join leads l on l.id = r.lead_id
        where r.res_date = p_day and coalesce(r.status, '') not in ('Cancelled', 'Refunded')
        group by 1, 2, 3, 4) x), '[]'::jsonb),
    'leads', coalesce((select jsonb_agg(x) from (
        select coalesce(p.name, 'Unassigned') ag, coalesce(l.course, '?') course, count(*) n
        from leads l left join profiles p on p.id = l.agent_id
        where (l.assigned_at at time zone 'Africa/Cairo')::date = p_day
        group by 1, 2) x), '[]'::jsonb),
    'reports', coalesce((select jsonb_agg(distinct p.name)
        from daily_reports d join profiles p on p.id = d.agent_id
        where d.report_date = p_day), '[]'::jsonb)
  )
$$;
revoke all on function public.asser_report_data(date) from public, anon, authenticated;

-- 2) Post the numbers to the web app (used by the nightly tick, and by hand for a test: select public.asser_report_post();).
create or replace function public.asser_report_post()
returns bigint language plpgsql security definer set search_path = public as $$
declare
  u text := (select value from app_secrets where key = 'asser_report_url');
begin
  if u is null or u = '' then return null; end if;
  return net.http_post(
    url := u,
    body := jsonb_build_object('action', 'asser_report', 'data', public.asser_report_data((now() at time zone 'Africa/Cairo')::date)),
    headers := '{"Content-Type":"application/json"}'::jsonb, -- pg_net here refuses anything but application/json
    timeout_milliseconds := 60000);
end $$;
revoke all on function public.asser_report_post() from public, anon, authenticated;

-- 3) Runs every hour at :55 (UTC); sends once a day, in the 23:xx Cairo hour (works with or without summer time).
create or replace function public.asser_report_tick()
returns void language plpgsql security definer set search_path = public as $$
declare
  c timestamp := now() at time zone 'Africa/Cairo';
  d text := to_char(c, 'YYYY-MM-DD');
begin
  if extract(hour from c)::int <> 23 then return; end if;
  if (select value #>> '{}' from settings where key = 'asser_report_fired') = d then return; end if;
  if (select value from app_secrets where key = 'asser_report_url') is null then return; end if;
  insert into settings(key, value) values ('asser_report_fired', to_jsonb(d))
    on conflict (key) do update set value = excluded.value;
  perform public.asser_report_post();
end $$;
revoke all on function public.asser_report_tick() from public, anon, authenticated;

select cron.schedule('asser-report', '55 * * * *', 'select public.asser_report_tick()');

-- Test by hand (sends the report for any day): select net.http_post(url := (select value from app_secrets where key='asser_report_url'),
--   body := jsonb_build_object('action','asser_report','data', public.asser_report_data(date '2026-12-15')),
--   headers := '{"Content-Type":"application/json"}'::jsonb, timeout_milliseconds := 60000);
-- After the web app is deployed, save its URL (the /exec link):
-- insert into app_secrets(key, value) values ('asser_report_url', 'https://script.google.com/macros/s/XXXX/exec')
--   on conflict (key) do update set value = excluded.value;
