-- update 43: the same mobile can be a client on two different courses
-- (an agent adds an existing number for another course = a second client; same course = same client as before)

-- a course's "family": Edukido and the courses under it count as one course
create or replace function public.course_family(c text) returns text
language sql stable security definer set search_path to 'public' as $$
  select coalesce((select coalesce(nullif(parent,''), name) from public.courses where name = c limit 1), c)
$$;
grant execute on function public.course_family(text) to authenticated;

-- who has this number, now with the course
drop function if exists public.lead_phone_owner(text);
create function public.lead_phone_owner(p text)
returns table(agent text, status text, created_at timestamptz, course text)
language sql stable security definer set search_path to 'public' as $$
  select coalesce(pr.name,'Unassigned'), l.status, l.created_at, l.course
  from public.leads l left join public.profiles pr on pr.id = l.agent_id
  where public.me_active() and length(regexp_replace(coalesce(p,''),'\D','','g')) >= 9
    and right(regexp_replace(l.phone,'\D','','g'),10) = right(regexp_replace(p,'\D','','g'),10)
  order by l.created_at limit 10
$$;
grant execute on function public.lead_phone_owner(text) to authenticated;

-- moving an existing number only touches the client on that course (not the same person's other course)
create or replace function public.claim_lead(p_phone text, p_agent uuid, p_name text default null, p_course text default null,
  p_platform text default null, p_city text default null, p_note text default null)
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare k text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10); n int; who uuid := auth.uid();
  fam text := public.course_family(nullif(p_course,''));
begin
  if who is null or not public.me_active() then raise exception 'not allowed'; end if;
  if not (public.is_admin() or p_agent = who or p_agent = any (public.visible_agents())) then raise exception 'not allowed'; end if;
  if length(k) < 10 then return 0; end if;
  if not public.is_admin() and exists (select 1 from public.leads l where right(regexp_replace(l.phone, '\D', '', 'g'), 10) = k
      and l.status = 'Reserved' and l.agent_id is distinct from p_agent and (fam is null or public.course_family(l.course) = fam)) then
    raise exception 'RESERVED_ELSEWHERE'; end if;
  insert into public.lead_events(lead_id, type, by, comment, data)
  select l.id, 'reassigned', who, nullif(p_note, ''), jsonb_build_object('from', l.agent_id, 'to', p_agent, 'new_client', true, 'course', p_course, 'platform', p_platform)
  from public.leads l where right(regexp_replace(l.phone, '\D', '', 'g'), 10) = k and (fam is null or public.course_family(l.course) = fam);
  update public.leads l set agent_id = p_agent, status = 'New', assigned_at = now(), follow_up = null, follow_up_at = null,
    course = coalesce(nullif(p_course, ''), l.course), platform = coalesce(nullif(p_platform, ''), l.platform), city = coalesce(nullif(p_city, ''), l.city),
    name = case when coalesce(nullif(p_name, ''), 'Unknown') <> 'Unknown' then p_name else l.name end
  where right(regexp_replace(l.phone, '\D', '', 'g'), 10) = k and (fam is null or public.course_family(l.course) = fam);
  get diagnostics n = row_count; return n;
end $function$;

-- one lead per number stays the rule for imports / distribution; a manual "add for another course" (flag below) is let through
create or replace function public.leads_one_per_phone() returns trigger
language plpgsql security definer set search_path to 'public' as $function$
declare k text := right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 10); ex record;
begin
  if length(k) < 10 then return new; end if;
  if current_setting('app.second_course', true) = '1'
     and not exists (select 1 from public.leads l where right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 10) = k
                     and public.course_family(l.course) = public.course_family(new.course)) then
    return new; end if;
  select l.* into ex from public.leads l where right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 10) = k order by l.created_at desc limit 1;
  if not found then return new; end if;
  if ex.status = 'Reserved' or ex.agent_id is not distinct from new.agent_id then return null; end if;
  insert into public.lead_events(lead_id, type, by, data) values (ex.id, 'reassigned', auth.uid(),
    jsonb_build_object('from', ex.agent_id, 'to', new.agent_id, 'came_again', true, 'course', new.course, 'platform', new.platform));
  update public.leads set agent_id = new.agent_id, status = 'New', assigned_at = now(), created_at = now(), follow_up = null, follow_up_at = null,
    course = coalesce(new.course, course), platform = coalesce(new.platform, platform) where id = ex.id;
  return null;
end $function$;

-- add the same number as a new client on a different course
create or replace function public.add_client_course(p_phone text, p_agent uuid, p_name text, p_course text, p_platform text,
  p_city text default null, p_note text default null)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
declare who uuid := auth.uid(); k text := right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10); nid uuid;
begin
  if who is null or not public.me_active() then raise exception 'not allowed'; end if;
  if not (public.is_admin() or p_agent = who or p_agent = any (public.visible_agents())) then raise exception 'not allowed'; end if;
  if length(k) < 10 or coalesce(p_course,'') = '' then raise exception 'phone and course needed'; end if;
  if exists (select 1 from public.leads l where right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 10) = k
             and public.course_family(l.course) = public.course_family(p_course)) then raise exception 'SAME_COURSE'; end if;
  perform set_config('app.second_course', '1', true);
  insert into public.leads(name, phone, city, course, platform, status, agent_id, assigned_at, created_by)
  values (coalesce(nullif(p_name,''),'Unknown'), p_phone, nullif(p_city,''), p_course, p_platform, 'New', p_agent, now(), who) returning id into nid;
  perform set_config('app.second_course', '', true);
  insert into public.lead_events(lead_id, type, by, comment, data)
  values (nid, 'created', who, nullif(p_note,''), jsonb_build_object('platform', p_platform, 'course', p_course, 'agent_id', p_agent, 'manual', true, 'second_course', true));
  return nid;
end $function$;
revoke all on function public.add_client_course(text, uuid, text, text, text, text, text) from public, anon;
grant execute on function public.add_client_course(text, uuid, text, text, text, text, text) to authenticated;
notify pgrst, 'reload schema';
