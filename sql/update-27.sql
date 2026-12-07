-- update-27: one open reservation per client per course.
-- A second reservation with the same mobile and the same course is refused while the first one is still open
-- (any status except Refunded / Cancelled). A different course, or a new booking after a refund or cancellation, is fine.
create or replace function public.reservations_no_dup() returns trigger language plpgsql security definer set search_path = public as $$
declare d record;
begin
  if new.phone is null or new.course is null then return new; end if;
  select r.code, r.status into d from public.reservations r
   where right(regexp_replace(r.phone,'\D','','g'),10) = right(regexp_replace(new.phone,'\D','','g'),10)
     and lower(trim(r.course)) = lower(trim(new.course))
     and coalesce(r.status,'') not in ('Refunded','Cancelled')
     and r.id is distinct from new.id
   limit 1;
  if found then
    raise exception 'DUP_RESERVATION %', d.code using errcode = 'P0001';
  end if;
  return new;
end $$;
drop trigger if exists reservations_no_dup on public.reservations;
create trigger reservations_no_dup before insert on public.reservations
  for each row execute function public.reservations_no_dup();
