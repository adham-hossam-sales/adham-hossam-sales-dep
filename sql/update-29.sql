-- update-29: remember whether each reservation reached its round Google Sheet.
alter table public.reservations add column if not exists sheet_at timestamptz;
alter table public.reservations add column if not exists sheet_note text;
-- the person who made the reservation (or a manager / admin who can see it) records the result
create or replace function public.mark_res_sheet(p_id public.reservations.id%type, p_ok boolean, p_note text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or not public.me_active() then raise exception 'not allowed'; end if;
  if not exists (select 1 from public.reservations r where r.id = p_id
                 and (public.is_admin() or r.agent_id = auth.uid() or r.created_by = auth.uid() or r.agent_id = any (public.visible_agents()))) then
    raise exception 'not allowed';
  end if;
  update public.reservations set sheet_at = case when p_ok then now() else sheet_at end, sheet_note = left(p_note, 300) where id = p_id;
end $$;
do $$ declare s text; begin select p.oid::regprocedure::text into s from pg_proc p where p.proname='mark_res_sheet'; execute 'revoke all on function '||s||' from public, anon'; execute 'grant execute on function '||s||' to authenticated'; end $$;
select column_name from information_schema.columns where table_name='reservations' and column_name like 'sheet%';
