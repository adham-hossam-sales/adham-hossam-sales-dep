-- update 44: a refund request can carry a screenshot (the sales person attaches it), so the admin can check it when reviewing
alter table public.refund_requests add column if not exists req_proof text;

drop function if exists public.refund_request(bigint, text, numeric, text, text, text, text);
create function public.refund_request(p_res bigint, p_kind text, p_amount numeric, p_why text, p_method text, p_phone text, p_name text, p_proof text default null)
returns bigint language plpgsql security definer set search_path to 'public' as $function$
declare r reservations; nid bigint;
begin
  if not public.me_active() or not public.can_see_reservation(p_res) then raise exception 'You can''t open a refund for this reservation'; end if;
  select * into r from reservations where id = p_res;
  if r.status in ('Refunded','Cancelled') then raise exception 'This reservation is already %', lower(r.status); end if;
  if coalesce(trim(p_why),'') = '' then raise exception 'Write why the client wants a refund'; end if;
  if coalesce(trim(p_phone),'') = '' or coalesce(trim(p_name),'') = '' then raise exception 'Write the number and the name the money goes back to'; end if;
  if p_amount is null or p_amount <= 0 then raise exception 'Enter the amount'; end if;
  if p_amount > coalesce(r.amount,0) then raise exception 'The client paid only % EGP', coalesce(r.amount,0); end if;
  begin
    insert into refund_requests(reservation_id, lead_id, agent_id, res_code, client_name, client_phone, course, kind, why, paid_snapshot, price_snapshot,
      suggested, requested_amount, method, wallet_phone, wallet_name, requested_by, req_proof)
    values (p_res, r.lead_id, r.agent_id, r.code, r.client_name, r.phone, r.course, p_kind, trim(p_why), coalesce(r.amount,0), r.price,
      public.refund_suggest(p_res, p_kind), p_amount, p_method, trim(p_phone), trim(p_name), auth.uid(), nullif(p_proof,''))
    returning id into nid;
  exception when unique_violation then raise exception 'There is already an open refund request for this reservation';
  end;
  if r.lead_id is not null then
    insert into lead_events(lead_id, type, comment, data, by)
    values (r.lead_id, 'refund_req', null, jsonb_build_object('code', r.code, 'amount', p_amount, 'kind', p_kind, 'why', trim(p_why), 'step', 'Requested'), auth.uid());
  end if;
  return nid;
end $function$;
revoke all on function public.refund_request(bigint, text, numeric, text, text, text, text, text) from public, anon;
grant execute on function public.refund_request(bigint, text, numeric, text, text, text, text, text) to authenticated;
notify pgrst, 'reload schema';
