-- Undo update-22: puts back the original row rules on leads and lead_events.
begin;
drop policy if exists leads_select on public.leads;
create policy leads_select on public.leads for select using (public.can_see_agent(agent_id));
drop policy if exists leads_update on public.leads;
create policy leads_update on public.leads for update using (public.can_see_agent(agent_id)) with check (public.can_see_agent(agent_id) or public.is_admin());
drop policy if exists events_select on public.lead_events;
create policy events_select on public.lead_events for select using (public.can_see_lead(lead_id));
commit;
