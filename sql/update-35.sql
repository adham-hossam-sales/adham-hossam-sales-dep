-- update-35: one client per phone number, always.
-- If a lead is inserted (import, new client, any path) with a number that is already in the system, no second copy is made:
-- the existing client moves to the new agent as New with today's date (unless it is Reserved, then it stays where it is).
create or replace function public.leads_one_per_phone() returns trigger language plpgsql security definer set search_path = public as $$
declare k text := right(regexp_replace(coalesce(new.phone, ''), '\D', '', 'g'), 10); ex record;
begin
  if length(k) < 10 then return new; end if;
  select l.* into ex from public.leads l where right(regexp_replace(coalesce(l.phone, ''), '\D', '', 'g'), 10) = k order by l.created_at desc limit 1;
  if not found then return new; end if;
  if ex.status = 'Reserved' or ex.agent_id is not distinct from new.agent_id then return null; end if;
  insert into public.lead_events(lead_id, type, by, data)
    values (ex.id, 'reassigned', auth.uid(), jsonb_build_object('from', ex.agent_id, 'to', new.agent_id, 'came_again', true, 'course', new.course, 'platform', new.platform));
  update public.leads set agent_id = new.agent_id, status = 'New', assigned_at = now(), created_at = now(), follow_up = null, follow_up_at = null,
      course = coalesce(new.course, course), platform = coalesce(new.platform, platform)
    where id = ex.id;
  return null;
end $$;
drop trigger if exists leads_one_per_phone on public.leads;
create trigger leads_one_per_phone before insert on public.leads for each row execute function public.leads_one_per_phone();
