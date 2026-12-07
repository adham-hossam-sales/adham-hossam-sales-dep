-- Numbers for the daily team report (read-only). Day = today in Cairo.
with d as (select (now() at time zone 'Africa/Cairo')::date d),
r as (select r.*, p.name ag, coalesce(nullif(split_part(coalesce((select name from groups g where g.id=r.group_id),r.round_name,''),' · ',1),''),'?') rnd,
  coalesce(to_char((l.created_at at time zone 'Africa/Cairo')::date,'DD/MM'),'no lead') ld
  from reservations r left join profiles p on p.id=r.agent_id left join leads l on l.id=r.lead_id, d
  where (r.created_at at time zone 'Africa/Cairo')::date=d.d and coalesce(r.status,'') not in ('Cancelled','Refunded')),
la as (select coalesce(p.name,'Unassigned') ag, coalesce(l.course,'?') c from leads l left join profiles p on p.id=l.agent_id, d where (l.assigned_at at time zone 'Africa/Cairo')::date=d.d),
ca as (select coalesce(e.status,'?') s from lead_events e, d where e.type='call' and (e.at at time zone 'Africa/Cairo')::date=d.d),
rp as (select p.name ag from daily_reports x join profiles p on p.id=x.agent_id, d where x.report_date=d.d)
select 'RES_AG' k, string_agg(a||'='||n,' ; ' order by n desc) v from (select coalesce(ag,'?') a,count(*) n from r group by 1) z
union all select 'RES_COURSE', string_agg(a||'='||n,' ; ') from (select coalesce(course,'?') a,count(*) n from r group by 1) z
union all select 'RES_ROUND', string_agg(a||'='||n,' ; ') from (select rnd a,count(*) n from r group by 1) z
union all select 'RES_LEADDATE', string_agg(a||'='||n,' ; ') from (select coalesce(course,'?')||' '||ld a,count(*) n from r group by 1) z
union all select 'LEADS_AG', string_agg(a||'='||n,' ; ' order by a) from (select ag||' / '||c a,count(*) n from la group by 1) z
union all select 'CALLS', string_agg(a||'='||n,' ; ' order by n desc) from (select s a,count(*) n from ca group by 1) z
union all select 'REFUNDED_TODAY', string_agg(coalesce(p.name,'?')||' / '||x.course||' / '||x.code,' ; ') from reservations x left join profiles p on p.id=x.agent_id, d where (x.created_at at time zone 'Africa/Cairo')::date=d.d and x.status='Refunded'
union all select 'REPORTS_SENT', string_agg(ag,', ') from rp
union all select 'INBOX_WAITING', count(*)::text from lead_inbox where distributed_at is null;
