-- update-20: mentors upload the transfer screenshots of their students:
--   Installments → 3 slots (installment 1 / 2 / 3), Cash → 1 slot. The plan can be switched any time.

-- 1) the payment plan of each student in a round (null = not chosen yet → guessed from the Plan text)
alter table public.round_entries add column if not exists pay_plan text check (pay_plan in ('cash','inst'));

-- 2) round payments can now be a screenshot slot; the amount is optional for those
alter table public.round_payments alter column amount drop not null;
alter table public.round_payments drop constraint if exists round_payments_amount_check;
alter table public.round_payments add constraint round_payments_amount_check check (amount is null or amount > 0);
alter table public.round_payments drop constraint if exists round_payments_kind_check;
alter table public.round_payments add constraint round_payments_kind_check check (kind in ('installment','remaining','full','other','inst1','inst2','inst3','cash'));
create unique index if not exists round_payments_slot on public.round_payments(entry_id, kind) where kind in ('inst1','inst2','inst3','cash');

-- 3) screenshots uploaded by mentors live under mentor/ in the same private bucket
create or replace function public.is_mentor_any() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select active and role in ('mentor','mentor_tl') from public.profiles where id = auth.uid()), false);
$$;
grant execute on function public.is_mentor_any() to authenticated;
drop policy if exists proofs_insert on storage.objects;
drop policy if exists proofs_select on storage.objects;
create policy proofs_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'payment-proofs' and (public.is_sales_staff() or (public.is_mentor_any() and name like 'mentor/%')));
create policy proofs_select on storage.objects for select to authenticated
  using (bucket_id = 'payment-proofs' and (public.is_sales_staff() or (public.is_mentor_any() and name like 'mentor/%')));

-- 4) the plan and the filled slots of every student in a group (for mentors and the team)
create or replace function public.guess_pay_plan(p text) returns text language sql immutable as $$
  select case when p ~* '(قسط|اقساط|أقساط|install)' then 'inst' when p ~* '(كاش|cash|full)' then 'cash' end;
$$;

create or replace function public.mentor_group_pay(p_group bigint)
returns table(entry_id bigint, pay_plan text, plan_guess text, slots jsonb)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_mentor_group(p_group) then raise exception 'You don''t have access to this group'; end if;
  return query
    select e.id, e.pay_plan, public.guess_pay_plan(e.plan),
           coalesce((select jsonb_object_agg(p.kind, jsonb_build_object('id', p.id, 'proof', p.proof_path, 'amount', p.amount, 'date', p.pay_date,
                                                                          'by', (select name from public.profiles where id = p.by)))
                       from public.round_payments p where p.entry_id = e.id and p.kind in ('inst1','inst2','inst3','cash')), '{}'::jsonb)
      from public.round_entries e where e.group_id = p_group;
end $$;
grant execute on function public.mentor_group_pay(bigint) to authenticated;

-- 5) switch a student between Cash and Installments
create or replace function public.mentor_set_plan(p_entry bigint, p_plan text) returns void
language plpgsql security definer set search_path = public as $$
declare g bigint;
begin
  select group_id into g from public.round_entries where id = p_entry;
  if g is null or not public.can_mentor_group(g) then raise exception 'You don''t have access to this student'; end if;
  if p_plan not in ('cash','inst') then raise exception 'Choose Cash or Installments'; end if;
  update public.round_entries set pay_plan = p_plan where id = p_entry;
end $$;
grant execute on function public.mentor_set_plan(bigint, text) to authenticated;

-- 6) put a screenshot in a slot (replaces the one there before)
create or replace function public.mentor_add_proof(p_entry bigint, p_kind text, p_path text, p_amount numeric default null, p_date date default null)
returns bigint language plpgsql security definer set search_path = public as $$
declare g bigint; rid bigint;
begin
  select group_id into g from public.round_entries where id = p_entry;
  if g is null or not public.can_mentor_group(g) then raise exception 'You don''t have access to this student'; end if;
  if p_kind not in ('inst1','inst2','inst3','cash') then raise exception 'Unknown slot'; end if;
  if p_path is null or p_path = '' then raise exception 'Upload the screenshot first'; end if;
  if p_amount is not null and p_amount <= 0 then raise exception 'The amount must be more than 0'; end if;
  insert into public.round_payments(entry_id, kind, amount, pay_date, proof_path, by, note)
  values (p_entry, p_kind, p_amount, coalesce(p_date, (now() at time zone 'Africa/Cairo')::date), p_path, auth.uid(), 'Uploaded from the Mentors page')
  on conflict (entry_id, kind) where kind in ('inst1','inst2','inst3','cash')
  do update set proof_path = excluded.proof_path, amount = coalesce(excluded.amount, public.round_payments.amount),
                pay_date = excluded.pay_date, by = excluded.by
  returning id into rid;
  return rid;
end $$;
grant execute on function public.mentor_add_proof(bigint, text, text, numeric, date) to authenticated;
