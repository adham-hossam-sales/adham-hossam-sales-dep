-- update-23: daily distribution: a number that is already in the system is not given out again as a new lead.
-- It comes back as "New" to the agent who already has it (if that agent is still active).
-- If its agent left (or it had none), it is given to an agent by the normal rules, on the same lead, so no duplicate is made.
-- Everything else is the same as before: once a day at the hour in Settings, agents ticked per course, daily cap.

create or replace function public.distribute_inbox(p_force boolean default false)
returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare
  r record; pick uuid; lid uuid; own_agent uuid; own_ok boolean;
  given int := 0; back int := 0; per jsonb := '{}'::jsonb;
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
    -- already in the system?
    lid := null; own_agent := null; own_ok := false;
    if r.phone is not null and r.phone <> '' then
      select l.id, l.agent_id, coalesce(p.active, false) into lid, own_agent, own_ok
        from public.leads l left join public.profiles p on p.id = l.agent_id
        where l.phone = r.phone
        order by coalesce(p.active, false) desc, l.created_at desc
        limit 1;
    end if;

    if lid is not null and own_agent is not null and own_ok then
      -- back to the agent who already has the number, as a new call
      update public.leads set status = 'New', assigned_at = now(), follow_up = null, follow_up_at = null where id = lid;
      insert into public.lead_events(lead_id, type, by, data)
        values (lid, 'reassigned', who, jsonb_build_object('auto', true, 'back_from_sheet', true, 'from', own_agent, 'to', own_agent, 'course', r.course, 'sheet', r.tab, 'row', r.row_no));
      update public.lead_inbox set distributed_at = now(), lead_id = lid, agent_id = own_agent, skipped = null where id = r.id;
      per := jsonb_set(per, array[own_agent::text], to_jsonb(coalesce((per->>own_agent::text)::int, 0) + 1));
      back := back + 1;
      continue;
    end if;

    select agent_id into pick from _dist_load
      where r.course = any(courses) and (cap is null or today < cap)
      order by run, backlog, today, random() limit 1;
    if pick is null then
      update public.lead_inbox set skipped = 'no agent available for ' || r.course where id = r.id;
      continue;
    end if;

    if lid is not null then
      -- known number whose agent left (or had none): give the same lead to the picked agent, no duplicate
      update public.leads set agent_id = pick, status = 'New', assigned_at = now(), follow_up = null, follow_up_at = null where id = lid;
      insert into public.lead_events(lead_id, type, by, data)
        values (lid, 'reassigned', who, jsonb_build_object('auto', true, 'back_from_sheet', true, 'from', own_agent, 'to', pick, 'course', r.course, 'sheet', r.tab, 'row', r.row_no));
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
  insert into public.dist_runs(by, auto, given, waiting, detail) values (who, who is null, given + back, waiting, per);
  return jsonb_build_object('given', given, 'back_to_owner', back, 'waiting', waiting, 'per_agent', per);
end $function$;
