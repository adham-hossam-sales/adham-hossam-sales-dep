// Supabase connection. The anon key is public by design; the database rules (RLS) decide what each person can see.
// On Vercel you can override both with NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY.
export const SALES_DESK_CONFIG = {
  SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL || "https://iullsdhjaifrqhoymwkf.supabase.co",
  SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Iml1bGxzZGhqYWlmcnFob3ltd2tmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTUwNDUxNDgsImV4cCI6MjExMDYyMTE0OH0.vxGtFm45QlANu3wZxwPXL0k51w9AYBMmGoQ9M6tzDsg",
};
