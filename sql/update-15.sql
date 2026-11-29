-- update-15: any active user can add a new client. Agents only on themselves; managers keep the existing rule.
drop policy if exists leads_insert_own on public.leads;
create policy leads_insert_own on public.leads for insert
  with check (public.me_active() and agent_id = auth.uid());
-- who already has this number (agents cannot see other agents' leads, so ask the database)
create or replace function public.lead_phone_owner(p text)
returns table(agent text, status text, created_at timestamptz)
language sql stable security definer set search_path = public as $$
  select coalesce(pr.name,'Unassigned'), l.status, l.created_at
    from public.leads l left join public.profiles pr on pr.id = l.agent_id
   where public.me_active()
     and length(regexp_replace(coalesce(p,''),'\D','','g')) >= 9
     and right(regexp_replace(l.phone,'\D','','g'),10) = right(regexp_replace(p,'\D','','g'),10)
   order by l.created_at limit 3
$$;
grant execute on function public.lead_phone_owner(text) to authenticated;
