begin;
create table if not exists public.native_games (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(title) between 1 and 100),
  type text not null check (type in ('pickup','practice','rental')),
  province text not null,
  city text not null check (char_length(city) between 1 and 30),
  venue text not null check (char_length(venue) between 1 and 150),
  date date not null,
  start_time time not null,
  end_time time not null check (end_time > start_time),
  fee integer not null check (fee between 0 and 10000000),
  description text not null check (char_length(description) between 1 and 2000),
  phone text not null default '',
  kakao_url text not null default '',
  status text not null default 'open' check (status in ('open','closed','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.game_applications (
  id uuid primary key default gen_random_uuid(),
  game_id uuid not null references public.native_games(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  message text not null default '' check (char_length(message) <= 500),
  status text not null default 'pending' check (status in ('pending','accepted','rejected','withdrawn','cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(game_id,user_id)
);
create index if not exists native_games_date on public.native_games(date,start_time);
create index if not exists native_games_owner on public.native_games(owner_id,date desc);
create index if not exists game_applications_user on public.game_applications(user_id,updated_at desc);
alter table public.native_games enable row level security;
alter table public.game_applications enable row level security;
revoke all on public.native_games, public.game_applications from public, anon, authenticated;
grant all on public.native_games, public.game_applications to service_role;

-- Serialize applications and host changes on the game row, including duplicate submissions.
create or replace function public.change_native_game(p_actor uuid,p_game uuid,p_action text,p_payload jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path=public as $$
declare g native_games%rowtype; a game_applications%rowtype;
begin
  select * into g from native_games where id=p_game for update;
  if not found then raise exception 'game_missing'; end if;
  if p_action in ('edit','open','close','cancel','accept','reject') then
    if g.owner_id <> p_actor then raise exception 'not_owner'; end if;
    if g.status='cancelled' then raise exception 'invalid_transition'; end if;
  end if;
  if p_action='apply' then
    if g.owner_id=p_actor then raise exception 'self_apply'; end if;
    if g.status<>'open' or (g.date+g.start_time) at time zone 'Asia/Seoul' <= now() then raise exception 'not_open'; end if;
    select * into a from game_applications where game_id=p_game and user_id=p_actor;
    if found and a.status in ('pending','accepted') then return to_jsonb(a); end if;
    if found and a.status in ('rejected','cancelled') then raise exception 'invalid_transition'; end if;
    insert into game_applications(game_id,user_id,display_name,message)
    values(p_game,p_actor,p_payload->>'display_name',coalesce(p_payload->>'message',''))
    on conflict(game_id,user_id) do update set status='pending',display_name=excluded.display_name,message=excluded.message,updated_at=now()
    returning * into a;
    return to_jsonb(a);
  elsif p_action='withdraw' then
    update game_applications set status='withdrawn',updated_at=now()
    where game_id=p_game and user_id=p_actor and status in ('pending','accepted','withdrawn') returning * into a;
    if not found then raise exception 'application_missing'; end if;
    return to_jsonb(a);
  elsif p_action in ('accept','reject') then
    if (g.date+g.start_time) at time zone 'Asia/Seoul' <= now() then raise exception 'not_open'; end if;
    update game_applications set status=case when p_action='accept' then 'accepted' else 'rejected' end,updated_at=now()
    where id=(p_payload->>'application_id')::uuid and game_id=p_game and status='pending' returning * into a;
    if not found then raise exception 'invalid_transition'; end if;
    return to_jsonb(a);
  elsif p_action='edit' then
    if (g.date+g.start_time) at time zone 'Asia/Seoul' <= now() then raise exception 'not_open'; end if;
    -- Schedule changes require cancelling and re-registering when someone has applied.
    if exists(select 1 from game_applications where game_id=p_game and status in ('pending','accepted')) and
      (g.date<>(p_payload->>'date')::date or g.start_time<>(p_payload->>'start_time')::time or g.end_time<>(p_payload->>'end_time')::time or g.venue<>p_payload->>'venue' or g.fee<>(p_payload->>'fee')::integer or g.province<>p_payload->>'province' or g.city<>p_payload->>'city' or g.type<>p_payload->>'type') then
      raise exception 'schedule_locked';
    end if;
    update native_games set title=p_payload->>'title',type=p_payload->>'type',province=p_payload->>'province',city=p_payload->>'city',venue=p_payload->>'venue',date=(p_payload->>'date')::date,start_time=(p_payload->>'start_time')::time,end_time=(p_payload->>'end_time')::time,fee=(p_payload->>'fee')::integer,description=p_payload->>'description',phone=p_payload->>'phone',kakao_url=p_payload->>'kakao_url',updated_at=now() where id=p_game;
  elsif p_action in ('open','close','cancel') then
    if p_action='open' and (g.date+g.start_time) at time zone 'Asia/Seoul' <= now() then raise exception 'not_open'; end if;
    update native_games set status=case p_action when 'open' then 'open' when 'close' then 'closed' else 'cancelled' end,updated_at=now() where id=p_game;
    if p_action='cancel' then update game_applications set status='cancelled',updated_at=now() where game_id=p_game and status in ('pending','accepted'); end if;
  else raise exception 'invalid_transition';
  end if;
  return jsonb_build_object('ok',true);
end;
$$;
revoke all on function public.change_native_game(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.change_native_game(uuid,uuid,text,jsonb) to service_role;
commit;
