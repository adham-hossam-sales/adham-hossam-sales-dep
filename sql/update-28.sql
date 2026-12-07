-- update-28: a number lives with one agent only.
-- 1) Daily distribution: a number that is already in the system is given to the agent the normal rules pick today
--    (course + daily cap + rotation), on the same lead, so it leaves the old agent's list. No duplicate is made.
-- 2) New client: if the number is already in the system, the existing lead moves to the agent it is added for
--    (claim_lead) instead of making a second copy, so the old agent stops seeing it.
-- To undo: run sql/update-23.sql again and drop function public.claim_lead.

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

  create temp table if not exists _dist_load(agent_id uuid primary key, run int, backlog int, today int, cap int, courses text[]) on commit drop;
  delete from _dist_load;
  insert into _dist_load
    select d.agent_id, 0,
      (select count(*) from public.leads l where l.agent_id = d.agent_id and l.status = 'New'),
      (select count(*) from public.leads l where l.agent_id = d.agent_id and l.source_key like 'idm:%' and (l.assigned_at at time zone 'Africa/Cairo')::date = day),
      d.daily_cap, d.courses
    from public.dist_rules d join public.profiles p on p.id = d.agent_id
    where d.active and p.active;

  for r in select * from public.lead_inbox where distributed_at is null order by id loop
    select agent_id into pick from _dist_load
      where r.course = any(courses) and (cap is null or today < cap)
      order by run, backlog, today, random() limit 1;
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
    update _dist_load set run = run + 1, today = today + 1 where agent_id = pick;
    per := jsonb_set(per, array[pick::text], to_jsonb(coalesce((per->>pick::text)::int, 0) + 1));
    given := given + 1;
  end loop;

  select count(*) into waiting from public.lead_inbox where distributed_at is null;
  insert into public.dist_runs(by, auto, given, waiting, detail) values (who, who is null, given, waiting, per);
  return jsonb_build_object('given', given, 'already_in_system_moved', moved, 'waiting', waiting, 'per_agent', per);
end $function$;

-- New client with a number that is already in the system: move it (every copy) to the agent it is being added for.
-- Agents may only move it to themselves; team leaders to agents they manage; admins to anyone.
create or replace function public.claim_lead(p_phone text, p_agent uuid, p_name text default null, p_course text default null,
  p_platform text default null, p_city text default null, p_note text default null)
returns int language plpgsql security definer set search_path = public as $$
declare k text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10); n int; who uuid := auth.uid();
begin
  if who is null or not public.me_active() then raise exception 'not allowed'; end if;
  if not (public.is_admin() or p_agent = who or p_agent = any (public.visible_agents())) then raise exception 'not allowed'; end if;
  if length(k) < 10 then return 0; end if;
  insert into public.lead_events(lead_id, type, by, comment, data)
    select l.id, 'reassigned', who, nullif(p_note, ''), jsonb_build_object('from', l.agent_id, 'to', p_agent, 'new_client', true, 'course', p_course, 'platform', p_platform)
      from public.leads l where right(regexp_replace(l.phone, '\D', '', 'g'), 10) = k;
  update public.leads l set agent_id = p_agent, status = 'New', assigned_at = now(), follow_up = null, follow_up_at = null,
      course = coalesce(nullif(p_course, ''), l.course), platform = coalesce(nullif(p_platform, ''), l.platform),
      city = coalesce(nullif(p_city, ''), l.city),
      name = case when coalesce(nullif(p_name, ''), 'Unknown') <> 'Unknown' then p_name else l.name end
    where right(regexp_replace(l.phone, '\D', '', 'g'), 10) = k;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.claim_lead(text, uuid, text, text, text, text, text) from public, anon;
grant execute on function public.claim_lead(text, uuid, text, text, text, text, text) to authenticated;
