-- update-21: due dates for installments, the Team Leader Mentor marks students withdrawn / deferred (with the reason), and a Finance view

-- 1) why / when / who changed the status, and the due date of each installment
alter table public.round_entries add column if not exists status_reason text;
alter table public.round_entries add column if not exists status_set_at timestamptz;
alter table public.round_entries add column if not exists status_set_by uuid references public.profiles(id) on delete set null;
alter table public.round_entries add column if not exists inst_due jsonb not null default '{}'::jsonb;

-- the reason shows in the updates of the group
create or replace function public.log_round_entry() returns trigger
language plpgsql security definer set search_path = public as $$
declare ch jsonb := '{}'::jsonb; f text; o jsonb; n jsonb; who uuid := auth.uid(); wname text; rname text;
begin
  select name into wname from public.profiles where id = who;
  if tg_op = 'DELETE' then
    select name into rname from public.rounds where id = old.round_id;
    insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name, group_id)
    values (old.id, old.round_id, rname, old.name, old.phone, 'removed', jsonb_build_object('status', jsonb_build_array(old.status, null)), who, wname, old.group_id);
    return old;
  end if;
  select name into rname from public.rounds where id = new.round_id;
  if tg_op = 'INSERT' then
    insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name, group_id)
    values (new.id, new.round_id, rname, new.name, new.phone, 'added',
            jsonb_build_object('status', jsonb_build_array(null, new.status), 'location', jsonb_build_array(null, new.location), 'source', jsonb_build_array(null, new.source)), who, wname, new.group_id);
    return new;
  end if;
  foreach f in array array['status','location','group_id','name','phone','agent','deposit','plan','notes','booked_on','received_on','email','status_reason'] loop
    o := to_jsonb(old) -> f; n := to_jsonb(new) -> f;
    if o is distinct from n then ch := ch || jsonb_build_object(f, jsonb_build_array(o, n)); end if;
  end loop;
  if old.round_id is distinct from new.round_id then
    ch := ch || jsonb_build_object('round', jsonb_build_array((select name from public.rounds where id = old.round_id), rname));
  end if;
  if ch <> '{}'::jsonb then
    insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name, group_id, old_group_id)
    values (new.id, new.round_id, rname, new.name, new.phone, 'changed', ch, who, wname, new.group_id,
            case when old.group_id is distinct from new.group_id then old.group_id end);
    if old.round_id is distinct from new.round_id then
      insert into public.round_entry_log(entry_id, round_id, round_name, person, phone, action, changes, by, by_name, group_id, old_group_id)
      values (new.id, old.round_id, (select name from public.rounds where id = old.round_id), new.name, new.phone, 'changed', ch, who, wname, new.group_id,
              case when old.group_id is distinct from new.group_id then old.group_id end);
    end if;
  end if;
  return new;
end $$;

create or replace function public.mentor_group_updates(p_group bigint, p_limit int default 300)
returns table(at timestamptz, action text, person text, phone text, changes jsonb, by_name text, round_name text, left_group boolean)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_mentor_group(p_group) then raise exception 'You don''t have access to this group'; end if;
  return query
    select l.at, l.action, l.person, l.phone,
           (select coalesce(jsonb_object_agg(k, v), '{}'::jsonb) from jsonb_each(coalesce(l.changes, '{}'::jsonb)) x(k, v)
             where k in ('status','status_reason','location','group_id','name','phone','email','round')),
           l.by_name, l.round_name, (l.old_group_id = p_group and l.group_id is distinct from p_group)
      from public.round_entry_log l
     where l.group_id = p_group or l.old_group_id = p_group
     order by l.at desc
     limit greatest(1, least(p_limit, 1000));
end $$;

-- 2) the Team Leader Mentor (and admin / rounds team) can mark a student withdrawn (red) or deferred (orange), or bring them back
create or replace function public.mentor_set_status(p_entry bigint, p_status text, p_reason text default null) returns void
language plpgsql security definer set search_path = public as $$
declare g bigint;
begin
  select group_id into g from public.round_entries where id = p_entry;
  if g is null or not public.can_mentor_group(g) or not (public.is_admin() or public.has_rounds() or public.is_mentor_tl()) then
    raise exception 'Only the Team Leader Mentor can change the status';
  end if;
  if p_status not in ('Withdrawn','Deferred out','Active') then raise exception 'Choose Withdrawn, Deferred or Active'; end if;
  if p_status <> 'Active' and coalesce(trim(p_reason), '') = '' then raise exception 'Write the reason'; end if;
  update public.round_entries
     set status = p_status, status_reason = nullif(trim(coalesce(p_reason, '')), ''), status_set_at = now(), status_set_by = auth.uid()
   where id = p_entry;
end $$;
grant execute on function public.mentor_set_status(bigint, text, text) to authenticated;

-- 3) due date of an installment (empty date = remove it)
create or replace function public.mentor_set_due(p_entry bigint, p_kind text, p_date date) returns void
language plpgsql security definer set search_path = public as $$
declare g bigint;
begin
  select group_id into g from public.round_entries where id = p_entry;
  if g is null or not public.can_mentor_group(g) then raise exception 'You don''t have access to this student'; end if;
  if p_kind not in ('inst1','inst2','inst3','cash') then raise exception 'Unknown slot'; end if;
  update public.round_entries
     set inst_due = case when p_date is null then inst_due - p_kind else inst_due || jsonb_build_object(p_kind, p_date) end
   where id = p_entry;
end $$;
grant execute on function public.mentor_set_due(bigint, text, date) to authenticated;

-- 4) the group page now also gets the due dates and the reason of the status
drop function if exists public.mentor_group_pay(bigint);
create function public.mentor_group_pay(p_group bigint)
returns table(entry_id bigint, pay_plan text, plan_guess text, slots jsonb, inst_due jsonb, status_reason text, status_set_at timestamptz, status_by text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_mentor_group(p_group) then raise exception 'You don''t have access to this group'; end if;
  return query
    select e.id, e.pay_plan, public.guess_pay_plan(e.plan),
           coalesce((select jsonb_object_agg(p.kind, jsonb_build_object('id', p.id, 'proof', p.proof_path, 'amount', p.amount, 'date', p.pay_date,
                                                                          'by', (select name from public.profiles where id = p.by)))
                       from public.round_payments p where p.entry_id = e.id and p.kind in ('inst1','inst2','inst3','cash')), '{}'::jsonb),
           e.inst_due, e.status_reason, e.status_set_at, (select name from public.profiles where id = e.status_set_by)
      from public.round_entries e where e.group_id = p_group;
end $$;
grant execute on function public.mentor_group_pay(bigint) to authenticated;

-- 5) Finance: every student of every group with their payments, for the Team Leader Mentor / admin / rounds team
create or replace function public.mentor_finance()
returns table(entry_id bigint, group_id bigint, round_name text, name text, phone text, status text, pay_plan text, plan_guess text, plan text,
              slots jsonb, inst_due jsonb, status_reason text, status_set_at timestamptz, status_by text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not (public.me_active() and (public.is_admin() or public.has_rounds() or public.is_mentor_tl())) then
    raise exception 'Finance is for the Team Leader Mentor and the admin';
  end if;
  return query
    select e.id, e.group_id, r.name, e.name, e.phone, e.status, e.pay_plan, public.guess_pay_plan(e.plan), e.plan,
           coalesce((select jsonb_object_agg(p.kind, jsonb_build_object('amount', p.amount, 'date', p.pay_date, 'proof', p.proof_path))
                       from public.round_payments p where p.entry_id = e.id and p.kind in ('inst1','inst2','inst3','cash')), '{}'::jsonb),
           e.inst_due, e.status_reason, e.status_set_at, (select pr.name from public.profiles pr where pr.id = e.status_set_by)
      from public.round_entries e left join public.rounds r on r.id = e.round_id
     where e.group_id is not null;
end $$;
grant execute on function public.mentor_finance() to authenticated;
