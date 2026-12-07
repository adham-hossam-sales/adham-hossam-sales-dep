-- update-25: a refund takes the student out of their round automatically.
-- When a refund is requested (status Requested, Approved or Paid), the student's round entry becomes
-- "Refunded" (reason "Refund"), so they stop counting in the round and free their seat. The Google Sheets
-- sync leaves it alone (source = 'request', like the mentors' withdrawal requests).
-- If the refund is then Rejected, Cancelled or turned into a Deferral, the entry goes back to what it was
-- (unless someone changed it in the meantime).

alter table public.refund_requests
  add column if not exists round_entry_id bigint,
  add column if not exists round_prev jsonb;

-- take the student of refund p_id out of their round (by the reservation, else by phone in an active entry)
create or replace function public.refund_round_out(p_id bigint) returns void
language plpgsql security definer set search_path to 'public' as $$
declare q record; eid bigint; est text; esrc text; erea text;
begin
  select * into q from public.refund_requests where id = p_id;
  if not found or q.status not in ('Requested','Approved','Paid') then return; end if;
  if q.reservation_id is not null then
    select id, status, source, status_reason into eid, est, esrc, erea from public.round_entries
      where reservation_id = q.reservation_id order by id desc limit 1;
  end if;
  if eid is null and q.client_phone is not null then
    select id, status, source, status_reason into eid, est, esrc, erea from public.round_entries
      where right(regexp_replace(phone, '\D', '', 'g'), 10) = right(regexp_replace(q.client_phone, '\D', '', 'g'), 10)
        and status in ('Active','Deferred in','Later start')
      order by created_at desc limit 1;
  end if;
  if eid is null or est not in ('Active','Deferred in','Later start') then return; end if;
  update public.refund_requests
    set round_entry_id = eid, round_prev = jsonb_build_object('status', est, 'source', esrc, 'status_reason', erea)
    where id = q.id;
  update public.round_entries
    set status = 'Refunded', source = 'request', status_reason = 'Refund', status_set_at = now(),
        status_set_by = coalesce(auth.uid(), q.requested_by), updated_at = now()
    where id = eid;
end $$;

-- put the student back if the refund did not go ahead
-- (keep_request_rows does not let a 'request' row go back to 'sync', so it comes back as 'manual')
create or replace function public.refund_round_back(p_id bigint) returns void
language plpgsql security definer set search_path to 'public' as $$
declare q record;
begin
  select * into q from public.refund_requests where id = p_id;
  if not found or q.round_entry_id is null or q.round_prev is null then return; end if;
  update public.round_entries
    set status = coalesce(q.round_prev->>'status', 'Active'),
        source = case when coalesce(q.round_prev->>'source','') in ('', 'sync') then 'manual' else q.round_prev->>'source' end,
        status_reason = q.round_prev->>'status_reason', status_set_at = now(), status_set_by = auth.uid(), updated_at = now()
    where id = q.round_entry_id and status in ('Refunded','Withdrawn') and status_reason = 'Refund';
  update public.refund_requests set round_prev = null where id = q.id;
end $$;

create or replace function public.refund_round_sync() returns trigger
language plpgsql security definer set search_path to 'public' as $$
begin
  if new.status in ('Requested','Approved','Paid')
     and (tg_op = 'INSERT' or coalesce(old.status, '') not in ('Requested','Approved','Paid')) then
    perform public.refund_round_out(new.id);
  elsif tg_op = 'UPDATE' and new.status in ('Rejected','Cancelled','Deferred')
     and old.status in ('Requested','Approved','Paid') then
    perform public.refund_round_back(new.id);
  end if;
  return null;
end $$;

drop trigger if exists refund_round_sync on public.refund_requests;
create trigger refund_round_sync after insert or update of status on public.refund_requests
  for each row execute function public.refund_round_sync();

revoke all on function public.refund_round_out(bigint) from public, anon, authenticated;
revoke all on function public.refund_round_back(bigint) from public, anon, authenticated;

-- refunds already open now
select public.refund_round_out(id) from public.refund_requests
  where status in ('Requested','Approved','Paid') and round_entry_id is null;
