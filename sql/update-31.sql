-- update-31 (applied 8/12 from the SQL editor by patching public.distribute_inbox):
-- 1) the daily cap and the per-course caps count what each agent got today from lead_inbox (numbers that already
--    existed and were moved to the agent count too, not only brand-new leads);
-- 2) a number that already existed is given with today's date (created_at = now()), like a new lead.
do $do$ declare d text; begin d := pg_get_functiondef('public.distribute_inbox(boolean)'::regprocedure);
 d := replace(d, $a$(select count(*) from public.leads l where l.agent_id = d.agent_id and l.source_key like 'idm:%' and (l.assigned_at at time zone 'Africa/Cairo')::date = day)$a$,
   $b$(select count(*) from public.lead_inbox i where i.agent_id = d.agent_id and i.skipped is null and (i.distributed_at at time zone 'Africa/Cairo')::date = day)$b$);
 d := replace(d, $a$(select l.course c, count(*) n from public.leads l where l.agent_id = d.agent_id and l.source_key like 'idm:%' and (l.assigned_at at time zone 'Africa/Cairo')::date = day group by l.course)$a$,
   $b$(select i.course c, count(*) n from public.lead_inbox i where i.agent_id = d.agent_id and i.skipped is null and (i.distributed_at at time zone 'Africa/Cairo')::date = day group by i.course)$b$);
 if position('created_at = now(), follow_up = null' in d) = 0 then
  d := replace(d, $a$assigned_at = now(), follow_up = null$a$, $b$assigned_at = now(), created_at = now(), follow_up = null$b$); end if;
 execute d; end $do$;

-- 8/12 later: a client who is Reserved with an agent can't be taken by another agent through "New client"
-- (claim_lead raises RESERVED_ELSEWHERE for non-admins), and the daily distribution never moves a Reserved client
-- (the inbox row is closed with skipped = 'already reserved with <agent>').
