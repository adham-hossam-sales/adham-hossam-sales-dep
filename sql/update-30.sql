-- update-30: a cap per course for an agent (dist_rules.course_caps, e.g. {"Marketing Course":15,"Graphic Empire":15}),
-- on top of the daily cap. Kholoud: Graphic, 30 a day. Ehsan: half Marketing / half Graphic, 30 a day at most.
alter table public.dist_rules add column if not exists course_caps jsonb;
create or replace function public.distribute_inbox(p_force boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  r record; pick uuid; lid uuid; own_agent uuid; k text;
  given int := 0; moved int := 0; per jsonb := '{}'::jsonb;
  day date := (now() at time zone 'Africa/Cairo')::date; who uuid := auth.uid(); waiting int;
begin
  if who is not null and not public.is_admin() then raise exception 'not allowed'; end if;
  if not p_force and coalesce((select value from public.settings where key = 'auto_dist_on'), 'false'::jsonb) <> 'true'::jsonb then
    return jsonb_build_object('skipped', 'off');
  end if;

  drop table if exists _dist_load;
  create temp table _dist_load(agent_id uuid primary key, run int, backlog int, today int, cap int, courses text[], ccap jsonb, ctoday jsonb) on commit drop;
  insert into _dist_load
    select d.agent_id, 0,
      (select count(*) from public.leads l where l.agent_id = d.agent_id and l.status = 'New'),
      (select count(*) from public.leads l where l.agent_id = d.agent_id and l.source_key like 'idm:%' and (l.assigned_at at time zone 'Africa/Cairo')::date = day),
      d.daily_cap, d.courses, coalesce(d.course_caps, '{}'::jsonb),
      coalesce((select jsonb_object_agg(c, n) from (select l.course c, count(*) n from public.leads l where l.agent_id = d.agent_id and l.source_key like 'idm:%' and (l.assigned_at at time zone 'Africa/Cairo')::date = day group by l.course) q), '{}'::jsonb)
    from public.dist_rules d join public.profiles p on p.id = d.agent_id
    where d.active and p.active;

  for r in select * from public.lead_inbox where distributed_at is null order by id loop
    select agent_id into pick from _dist_load
      where r.course = any(courses) and (cap is null or today < cap)
        and (ccap->>r.course is null or coalesce((ctoday->>r.course)::int, 0) < (ccap->>r.course)::int)
      order by coalesce((ctoday->>r.course)::int, 0), run, backlog, today, random() limit 1;
    if pick is null then
      update public.lead_inbox set skipped = 'no agent available for ' || r.course where id = r.id;
      continue;
    end if;

    -- already in the system? (same last 10 digits)
    lid := null; own_agent := null;
    k := right(regexp_replace(coalesce(r.phone, ''), '\D', '', 'g'), 10);
    if length(k) = 10 then
      select l.id, l.agent_id into lid, own_agent from public.leads l
        where l.phone = r.phone or right(regexp_replace(l.phone, '\D', '', 'g'), 10) = k
        order by l.created_at desc limit 1;
    end if;

    if lid is not null then
      -- every copy of the number goes to today's agent, as a new call
      insert into public.lead_events(lead_id, type, by, data)
        select l.id, 'reassigned', who, jsonb_build_object('auto', true, 'back_from_sheet', true, 'from', l.agent_id, 'to', pick, 'course', r.course, 'sheet', r.tab, 'row', r.row_no)
          from public.leads l where l.phone = r.phone or right(regexp_replace(l.phone, '\D', '', 'g'), 10) = k;
      update public.leads l set agent_id = pick, status = 'New', course = coalesce(r.course, l.course), assigned_at = now(), follow_up = null, follow_up_at = null
        where l.phone = r.phone or right(regexp_replace(l.phone, '\D', '', 'g'), 10) = k;
      moved := moved + 1;
    else
      insert into public.leads(name, phone, course, platform, status, agent_id, assigned_at, notes, source_key)
        values (coalesce(r.name, 'Unknown'), coalesce(r.phone, r.raw, ''), r.course, r.platform, 'New', pick, now(), r.note, 'idm:' || r.src_key)
        returning id into lid;
      insert into public.lead_events(lead_id, type, by, data)
        values (lid, 'created', who, jsonb_build_object('auto', true, 'course', r.course, 'platform', r.platform, 'agent_id', pick, 'sheet', r.tab, 'row', r.row_no));
    end if;

    update public.lead_inbox set distributed_at = now(), lead_id = lid, agent_id = pick, skipped = null where id = r.id;
    update _dist_load set run = run + 1, today = today + 1,
      ctoday = jsonb_set(ctoday, array[r.course], to_jsonb(coalesce((ctoday->>r.course)::int, 0) + 1)) where agent_id = pick;
    per := jsonb_set(per, array[pick::text], to_jsonb(coalesce((per->>pick::text)::int, 0) + 1));
    given := given + 1;
  end loop;

  select count(*) into waiting from public.lead_inbox where distributed_at is null;
  insert into public.dist_runs(by, auto, given, waiting, detail) values (who, who is null, given, waiting, per);
  return jsonb_build_object('given', given, 'already_in_system_moved', moved, 'waiting', waiting, 'per_agent', per);
end $function$;


update public.dist_rules d set daily_cap = 30, course_caps = null
  from public.profiles p where p.id = d.agent_id and p.name ilike 'kholoud%';
update public.dist_rules d set daily_cap = 30, courses = array['Marketing Course','Graphic Empire'], course_caps = '{"Marketing Course":15,"Graphic Empire":15}'::jsonb
  from public.profiles p where p.id = d.agent_id and p.name ilike 'ehsan%';
select p.name, d.courses, d.daily_cap, d.course_caps, d.active from public.dist_rules d join public.profiles p on p.id = d.agent_id order by p.name;
