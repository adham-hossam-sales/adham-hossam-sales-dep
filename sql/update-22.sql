-- update-22: faster row rules on leads and lead_events (same access as before).
-- Before: every row called can_see_agent()/can_see_lead(), which each read profiles several times,
-- so a query over all leads (search, counts) ran past the 8 s limit and was cancelled.
-- Now "who may I see" is worked out once per query and each row only compares agent_id with that list.
-- Access is unchanged: admins see everything, team leaders their own + their agents', agents their own.
-- To undo: run sql/rollback-22.sql.

begin;

-- the agents whose work the signed-in person may see (same rule as can_see_agent, worked out once)
create or replace function public.visible_agents() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(p.id), '{}'::uuid[]) from profiles p where public.can_see_agent(p.id);
$$;
revoke all on function public.visible_agents() from public;
grant execute on function public.visible_agents() to authenticated, anon;

drop policy if exists leads_select on public.leads;
create policy leads_select on public.leads for select
  using ((select public.is_admin()) or agent_id = any ((select public.visible_agents())::uuid[]));

drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads for update
  using ((select public.is_admin()) or agent_id = any ((select public.visible_agents())::uuid[]))
  with check (public.can_see_agent(agent_id) or public.is_admin());

drop policy if exists events_select on public.lead_events;
create policy events_select on public.lead_events for select
  using ((select public.is_admin())
         or exists (select 1 from public.leads l
                    where l.id = lead_events.lead_id
                      and l.agent_id = any ((select public.visible_agents())::uuid[])));

commit;
