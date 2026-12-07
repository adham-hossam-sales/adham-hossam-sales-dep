-- update-24: live updates. The app listens for changes to leads (Supabase Realtime), so tab counts and the
-- dashboard refresh by themselves when anyone updates a lead. Each person only receives changes to leads
-- they are allowed to see (the same row rules as everywhere else).
alter publication supabase_realtime add table public.leads;
