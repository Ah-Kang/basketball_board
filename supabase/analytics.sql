begin;
create extension if not exists pg_cron with schema pg_catalog;
create table if not exists public.usage_events (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('visit','click','active')),
  member boolean not null default false,
  event_id text,
  title text,
  area text,
  game_type text,
  seconds integer not null default 0 check (seconds between 0 and 30)
);
alter table public.usage_events enable row level security;
revoke all on public.usage_events from anon, authenticated;
grant all on public.usage_events to service_role;
create index if not exists usage_events_created on public.usage_events(created_at);
create or replace function public.analytics_summary() returns jsonb
language sql security invoker set search_path = public as $$
with recent as (select * from usage_events where created_at >= now() - interval '30 days'),
ranked as (select event_id, max(title) title, count(*) clicks from recent where kind='click' group by event_id order by clicks desc limit 30),
daily as (select (created_at at time zone 'Asia/Seoul')::date as "day", count(*) filter(where kind='click') as clicks, sum(seconds) as seconds from recent group by 1 order by 1)
select jsonb_build_object('sessions',(select count(distinct session_id) from recent),
'clicks',(select count(*) from recent where kind='click'),
'activeSeconds',(select coalesce(sum(seconds),0) from recent),
'memberClicks',(select count(*) from recent where kind='click' and member),
'top',(select coalesce(jsonb_agg(ranked),'[]') from ranked),
'daily',(select coalesce(jsonb_agg(daily),'[]') from daily));
$$;
revoke all on function public.analytics_summary() from public, anon, authenticated;
grant execute on function public.analytics_summary() to service_role;

-- Runs in the database even when the free web service or the Mac is asleep.
select cron.schedule('basketball-usage-retention', '0 * * * *',
  $$delete from public.usage_events where created_at < now() - interval '30 days'$$);
commit;
