-- Chole Rank: initial schema (PLAN.md §4).
--
-- All data access goes through server code with the service-role key.
-- RLS is enabled on every table with NO policies, so anon/authenticated clients can read nothing.
-- Ratings, peaks, W-L, streaks and awards are never stored; they are computed by replay().

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- players
create table public.players (
  id               uuid primary key default gen_random_uuid(),
  display_name     text not null check (char_length(btrim(display_name)) between 1 and 60),
  display_name_he  text check (display_name_he is null or char_length(btrim(display_name_he)) between 1 and 60),
  legacy_id       text unique,
  role             text not null default 'player' check (role in ('player', 'admin')),
  status           text not null default 'active' check (status in ('active', 'deactivated')),
  email            text unique check (email is null or email = lower(btrim(email))),
  phone            text check (phone is null or phone ~ '^\+[1-9][0-9]{7,14}$'),
  auth_user_id     uuid unique references auth.users (id) on delete set null,
  avatar_path      text,
  avatar_version   integer not null default 0,
  last_best_of     integer not null default 5 check (last_best_of in (3, 5, 7)),
  preferred_lang   text not null default 'he' check (preferred_lang in ('he', 'en')),
  merged_into      uuid references public.players (id),
  created_at       timestamptz not null default now(),
  check (merged_into is null or merged_into <> id)
);

-- ---------------------------------------------------------------- matches
create table public.matches (
  id                 uuid primary key default gen_random_uuid(),
  player_a_id        uuid not null references public.players (id),
  player_b_id        uuid not null references public.players (id),
  submitted_by       uuid references public.players (id),          -- null for imports
  best_of            integer not null check (best_of in (3, 5, 7)),
  sets_a             integer not null check (sets_a >= 0),
  sets_b             integer not null check (sets_b >= 0),
  game_scores        jsonb check (game_scores is null or jsonb_typeof(game_scores) = 'array'),
  status             text not null default 'pending'
                       check (status in ('pending', 'confirmed', 'disputed', 'voided', 'cancelled')),
  confirm_source     text check (confirm_source in ('opponent', 'auto_24h', 'admin', 'import')),
  dispute_reason     text,                                         -- shown only to the two players and admins
  played_on          date not null,
  auto_confirm_at    timestamptz,
  confirmed_at       timestamptz,
  cancelled_at       timestamptz,
  legacy_result_id  text unique,                                  -- import idempotency
  created_at         timestamptz not null default now(),

  check (player_a_id <> player_b_id),
  -- winner has (best_of+1)/2 sets, loser fewer
  check (greatest(sets_a, sets_b) = (best_of + 1) / 2 and least(sets_a, sets_b) < (best_of + 1) / 2),
  check (status <> 'pending' or auto_confirm_at is not null)
);

create index matches_status_auto_confirm_idx on public.matches (status, auto_confirm_at);
create index matches_player_a_idx on public.matches (player_a_id);
create index matches_player_b_idx on public.matches (player_b_id);
create index matches_played_on_idx on public.matches (played_on);

-- ---------------------------------------------------------------- external_results
-- Imported earlier matches against players who are not on our roster: shown on profiles, never rated.
create table public.external_results (
  id                   uuid primary key default gen_random_uuid(),
  player_id            uuid not null references public.players (id),
  opponent_name        text not null,
  opponent_legacy_id  text,
  won                  boolean not null,
  sets_for             integer not null,
  sets_against         integer not null,
  game_scores          jsonb,
  event_name           text,
  played_on            date not null,
  legacy_result_id    text not null,
  unique (player_id, legacy_result_id)
);

-- ---------------------------------------------------------------- push_subscriptions
create table public.push_subscriptions (
  id          uuid primary key default gen_random_uuid(),
  player_id   uuid not null references public.players (id) on delete cascade,
  endpoint    text not null unique,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- admin_actions (audit log)
create table public.admin_actions (
  id               uuid primary key default gen_random_uuid(),
  actor_player_id  uuid not null references public.players (id),
  action           text not null,
  target_type      text not null,
  target_id        uuid,
  before           jsonb,
  after            jsonb,
  created_at       timestamptz not null default now()
);

create index admin_actions_created_idx on public.admin_actions (created_at desc);

-- ---------------------------------------------------------------- lock down
alter table public.players            enable row level security;
alter table public.matches            enable row level security;
alter table public.external_results   enable row level security;
alter table public.push_subscriptions enable row level security;
alter table public.admin_actions      enable row level security;

revoke all on public.players, public.matches, public.external_results,
              public.push_subscriptions, public.admin_actions
  from anon, authenticated;

-- ---------------------------------------------------------------- avatars bucket
-- Public read; size and type limits enforced by Storage itself (the client-side resize can't be trusted).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 204800, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------- merge_players (PLAN.md §7)
-- Folds a duplicate profile (source) into the real one (target) in one transaction.
create or replace function public.merge_players(source_id uuid, target_id uuid, actor_id uuid)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  src public.players;
  tgt public.players;
begin
  if source_id = target_id then
    raise exception 'merge_players: source and target are the same player';
  end if;

  -- Lock both rows in a stable order to avoid deadlocks.
  perform 1 from public.players where id in (source_id, target_id) order by id for update;
  select * into src from public.players where id = source_id;
  select * into tgt from public.players where id = target_id;

  if src.id is null or tgt.id is null then
    raise exception 'merge_players: player not found';
  end if;
  if src.merged_into is not null then
    raise exception 'merge_players: source was already merged';
  end if;
  if tgt.merged_into is not null then
    raise exception 'merge_players: target was itself merged away';
  end if;
  if src.auth_user_id is not null and tgt.auth_user_id is not null then
    raise exception 'merge_players: both profiles have logins; resolve by hand';
  end if;

  -- 1. Matches between the two become voided; their player ids are NOT rewritten
  --    (rewriting would violate player_a_id <> player_b_id).
  update public.matches
     set status = 'voided'
   where status not in ('voided', 'cancelled')
     and ((player_a_id = source_id and player_b_id = target_id)
       or (player_a_id = target_id and player_b_id = source_id));

  -- 2. Move everything else.
  update public.matches set player_a_id = target_id
   where player_a_id = source_id and player_b_id <> target_id;
  update public.matches set player_b_id = target_id
   where player_b_id = source_id and player_a_id <> target_id;
  update public.matches set submitted_by = target_id where submitted_by = source_id;
  update public.push_subscriptions set player_id = target_id where player_id = source_id;

  insert into public.external_results
    (player_id, opponent_name, opponent_legacy_id, won, sets_for, sets_against,
     game_scores, event_name, played_on, legacy_result_id)
  select target_id, opponent_name, opponent_legacy_id, won, sets_for, sets_against,
         game_scores, event_name, played_on, legacy_result_id
    from public.external_results where player_id = source_id
  on conflict (player_id, legacy_result_id) do nothing;
  delete from public.external_results where player_id = source_id;

  -- 3. Clear unique fields on the source first, then fill the target.
  update public.players
     set auth_user_id = null, email = null, avatar_path = null
   where id = source_id;

  update public.players t
     set auth_user_id    = coalesce(src.auth_user_id, t.auth_user_id),
         -- a login's email is the verified one, so it wins when the login moves
         email           = case when src.auth_user_id is not null then src.email
                                else coalesce(t.email, src.email) end,
         role            = case when src.role = 'admin' or t.role = 'admin' then 'admin' else 'player' end,
         avatar_path     = coalesce(t.avatar_path, src.avatar_path),
         avatar_version  = case when t.avatar_path is null and src.avatar_path is not null
                                then greatest(t.avatar_version, src.avatar_version) + 1
                                else t.avatar_version end,
         display_name_he = coalesce(t.display_name_he, src.display_name_he),
         phone           = coalesce(t.phone, src.phone)
   where t.id = target_id;

  -- 4. Retire the source and collapse merge chains (A -> B -> C redirects in one hop).
  update public.players set merged_into = target_id, status = 'deactivated' where id = source_id;
  update public.players set merged_into = target_id where merged_into = source_id;

  insert into public.admin_actions (actor_player_id, action, target_type, target_id, before, after)
  values (actor_id, 'merge_players', 'player', target_id,
          jsonb_build_object('source', to_jsonb(src), 'target', to_jsonb(tgt)),
          (select to_jsonb(p) from public.players p where p.id = target_id));

  return target_id;
end;
$$;

revoke all on function public.merge_players(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_players(uuid, uuid, uuid) to service_role;
