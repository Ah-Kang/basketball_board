-- Run once in the Supabase SQL Editor before deploying personalized recommendations.
begin;
alter table public.profiles
  add column if not exists preferences jsonb not null default '{}'::jsonb
  check (jsonb_typeof(preferences) = 'object' and pg_column_size(preferences) <= 8192);
notify pgrst, 'reload schema';
commit;
