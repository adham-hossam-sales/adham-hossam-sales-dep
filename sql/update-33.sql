-- update-33: an agent can pick the day & time (group) for a reservation that has none yet, from "Log a call".
-- The reservation keeps all its data; only group_id (and the attendance mode of that group) is set.
create or replace function public.set_res_group(p_res bigint, p_group bigint)
returns void language plpgsql security definer set search_path = public as $$
declare r record; g record; who uuid := auth.uid();
begin
  if who is null or not public.me_active() then raise exception 'not allowed'; end if;
  select * into r from public.reservations where id = p_res;
  if not found then raise exception 'Reservation not found'; end if;
  if not (public.is_admin() or r.agent_id = who or r.agent_id = any (public.visible_agents())) then raise exception 'not allowed'; end if;
  if r.group_id is not null and not public.is_admin() then raise exception 'This reservation already has a group'; end if;
  select * into g from public.groups where id = p_group and active;
  if not found then raise exception 'Group not found'; end if;
  if coalesce(g.course, '') <> coalesce(r.course, '') then raise exception 'That group is for another course'; end if;
  update public.reservations set group_id = g.id, attendance = coalesce(nullif(g.mode, ''), attendance) where id = r.id;
  if r.lead_id is not null then
    update public.leads set group_id = g.id where id = r.lead_id;
    insert into public.lead_events(lead_id, type, by, data) values (r.lead_id, 'group_joined', who, jsonb_build_object('group_id', g.id, 'reservation', r.code));
  end if;
end $$;
grant execute on function public.set_res_group(bigint, bigint) to authenticated;
