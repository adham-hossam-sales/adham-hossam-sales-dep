-- update-40 (16/12): automatic distribution at 2 PM, days off respected
create extension if not exists pg_net;

-- a random key made inside the database; it only travels DB -> Apps Script -> DB on the automatic run
insert into app_secrets(key,value) values ('auto_dist_key', encode(extensions.gen_random_bytes(24),'hex')) on conflict (key) do nothing;

-- an agent is off today when the admin set a weekly day off or logged a leave for today
create or replace function public.agent_off_today(a uuid) returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists(select 1 from staff_log s where s.user_id=a and s.day=(now() at time zone 'Africa/Cairo')::date
                 and s.type in (select x->>'key' from jsonb_array_elements(coalesce((select value from settings where key='log_types'),'[]'::jsonb)) x where x->>'kind'='leave'))
      or extract(dow from (now() at time zone 'Africa/Cairo')::date)::int in (
           select jsonb_array_elements_text(coalesce((select value->(a::text) from settings where key='staff_off'),(select value from settings where key='weekly_off'),'[]'::jsonb))::int)
$f$;

-- distribute_inbox: nobody who is off today gets numbers (manual and automatic runs)
do $x$ declare d text := pg_get_functiondef('public.distribute_inbox'::regproc); begin
  if position('agent_off_today' in d)=0 then
    d := replace(d, 'where d.active and p.active;', 'where d.active and p.active and not public.agent_off_today(d.agent_id);');
    if position('agent_off_today' in d)=0 then raise exception 'distribute_inbox: anchor not found'; end if;
    execute d; end if; end $x$;

-- the whole automatic run, called by the Apps Script with the rows it read from the InstantDM sheet
create or replace function public.auto_dist_run(p_key text, p_rows jsonb, p_progress jsonb default '{}'::jsonb) returns jsonb
language plpgsql security definer set search_path to 'public' as $f$
declare t0 timestamptz := clock_timestamp(); added int; res jsonb; out_rows jsonb; skipped jsonb;
begin
  if p_key is null or p_key <> (select value from app_secrets where key='auto_dist_key') then raise exception 'bad key'; end if;
  insert into lead_inbox(src_key,tab,row_no,name,phone,raw,course,platform,note,sheet_date)
  select 'sheet:'||x.tab||':'||x.row_no||':'||x.phone, x.tab, x.row_no, nullif(x.name,''), x.phone, x.raw, x.course, nullif(x.platform,''), nullif(x.note,''), x.sheet_date
  from jsonb_to_recordset(coalesce(p_rows,'[]'::jsonb)) as x(tab text,row_no int,name text,phone text,raw text,course text,platform text,note text,sheet_date text)
  on conflict do nothing;
  get diagnostics added = row_count;
  with p as (select id, right(regexp_replace(phone,'\D','','g'),10) k, row_number() over (partition by right(regexp_replace(phone,'\D','','g'),10) order by id) rn from lead_inbox where distributed_at is null),
  dup as (update lead_inbox i set distributed_at=now(), skipped='repeated in this batch' from p where p.id=i.id and p.rn>1 returning i.id),
  rsv as (update lead_inbox i set distributed_at=now(), skipped='already reserved' from p, leads l where p.id=i.id and p.rn=1 and right(regexp_replace(l.phone,'\D','','g'),10)=p.k and l.status='Reserved' returning i.id),
  rec as (update lead_inbox i set distributed_at=now(), skipped='called in last 14 days' from p, leads l where p.id=i.id and p.rn=1 and right(regexp_replace(l.phone,'\D','','g'),10)=p.k and l.status<>'Reserved' and (l.last_call_at>now()-interval '14 days' or (l.assigned_at>now()-interval '3 days' and l.status='New')) returning i.id)
  select jsonb_build_object('repeated',(select count(*) from dup),'reserved',(select count(*) from rsv),'recent',(select count(*) from rec)) into skipped;
  res := public.distribute_inbox(true);
  select coalesce(jsonb_agg(jsonb_build_object('tab',tab,'row_no',row_no)),'[]'::jsonb) into out_rows from lead_inbox where distributed_at >= t0 and tab is not null;
  if p_progress is not null and p_progress <> '{}'::jsonb then
    update settings set value = coalesce(value,'{}'::jsonb) || p_progress || jsonb_build_object('updated', to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD HH24:MI')) where key='sheet_progress';
  end if;
  insert into settings(key,value) values ('auto_dist_last', jsonb_build_object('at', now(), 'added', added, 'skipped', skipped, 'result', res))
    on conflict (key) do update set value=excluded.value;
  return jsonb_build_object('added',added,'skipped',skipped,'result',res,'rows',out_rows);
end $f$;
grant execute on function public.auto_dist_run(text,jsonb,jsonb) to anon, authenticated;

create or replace function public.auto_dist_progress(p_key text) returns jsonb language sql stable security definer set search_path to 'public' as $f$
  select case when p_key = (select value from app_secrets where key='auto_dist_key') then (select value from settings where key='sheet_progress') end
$f$;
grant execute on function public.auto_dist_progress(text) to anon, authenticated;

-- every minute: at the chosen hour (settings auto_dist_hour, default 14), once a day, ask the Apps Script to run
create or replace function public.auto_dist_tick() returns void language plpgsql security definer set search_path to 'public' as $f$
declare h int := coalesce((select (value)::text::int from settings where key='auto_dist_hour'), 14); d text := to_char(now() at time zone 'Africa/Cairo','YYYY-MM-DD');
begin
  if coalesce((select value from settings where key='auto_dist_on'),'false'::jsonb) <> 'true'::jsonb then return; end if;
  if extract(hour from now() at time zone 'Africa/Cairo')::int <> h then return; end if;
  if (select value #>> '{}' from settings where key='auto_dist_fired') = d then return; end if;
  insert into settings(key,value) values ('auto_dist_fired', to_jsonb(d)) on conflict (key) do update set value=excluded.value;
  perform net.http_post(url := 'https://script.google.com/macros/s/AKfycbyk4hErTmIq3ELVo9LKmQLSi_wYhFxYiMIhtqTKl-w-e7jBsKtw5qDRKNgiZKwf4FKE/exec',
                        body := jsonb_build_object('action','auto','key',(select value from app_secrets where key='auto_dist_key')),
                        headers := '{"Content-Type":"text/plain"}'::jsonb, timeout_milliseconds := 60000);
end $f$;

-- 16/12 fixes (applied in the SQL editor):
-- * pg_net needs Content-Type application/json (auto_dist_tick headers changed).
-- * the website key (anon) has a short time limit, so the work is split: auto_dist_load (Apps Script loads rows, fast),
--   auto_dist_finish (skips + distribute_inbox, runs inside the minute job), auto_dist_status / auto_dist_colored (Apps Script polls, then colours).
-- * cron job 2 (auto_dist_tick) now runs every minute: select cron.alter_job(2, schedule := '* * * * *');
