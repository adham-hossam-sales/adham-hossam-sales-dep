-- update-26 (7 Dec 2026, applied in Supabase): PR "Round 9" merged into "PR Round 9".
-- The PR group in Settings was named "Round 9" while the round is "PR Round 9", so two bookings made a new round.
update public.groups set name = 'PR Round 9' where id = 29 and name = 'Round 9' and course = 'PR Course';
update public.reservations set round_name = 'PR Round 9' where id in (26, 28) and round_name = 'Round 9';
update public.round_entries set round_id = 19, updated_at = now() where round_id = 63;
delete from public.round_entry_log where round_id = 63;
delete from public.rounds where id = 63 and not exists (select 1 from public.round_entries where round_id = 63);
