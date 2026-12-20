-- A data version that changes only when the cached ladder's data changes (PERFORMANCE.md, Step 3).
--
-- rating_state() used max(updated_at) over players and matches, so any write moved it: a pending match
-- logged, a language or text-size switch, a role change. Those writes don't invalidate the 'ratings' cache
-- (they don't change the ladder), so every request after them saw a version mismatch and re-read
-- everything from the database until the cache entry expired.
--
-- Now a one-row table holds the version. Triggers bump it only for changes the cached snapshot contains:
-- confirmed matches (in, out, or edited) and the public player columns (PLAYER_COLUMNS in
-- src/server/queries.ts). Club settings keep their own updated_at, which rating_state() also reads.

create table public.rating_version (
  id boolean primary key default true check (id),
  v  timestamptz not null default clock_timestamp()
);
insert into public.rating_version (id) values (true);

alter table public.rating_version enable row level security;
revoke all on public.rating_version from anon, authenticated;
grant select on public.rating_version to service_role;

-- security definer: callers (service_role, Studio) need no write grant on rating_version.
create or replace function public.bump_rating_version() returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  update public.rating_version set v = clock_timestamp() where id;
  return null;
end;
$$;
revoke all on function public.bump_rating_version() from public, anon, authenticated;

-- Matches: only rows that are, or were, confirmed. Pending, disputed and cancelled matches are not in the
-- snapshot (overdue pending ones are read per request by rating_state()).
create trigger matches_rating_version_ins after insert on public.matches
  for each row when (new.status = 'confirmed') execute function public.bump_rating_version();
create trigger matches_rating_version_del after delete on public.matches
  for each row when (old.status = 'confirmed') execute function public.bump_rating_version();
create trigger matches_rating_version_upd after update on public.matches
  for each row when (old.status = 'confirmed' or new.status = 'confirmed')
  execute function public.bump_rating_version();

-- Players: every insert and delete; updates only when a public column changes (not role, email, phone,
-- language, text size, notification switches, last_best_of, ...).
create trigger players_rating_version_ins after insert on public.players
  for each row execute function public.bump_rating_version();
create trigger players_rating_version_del after delete on public.players
  for each row execute function public.bump_rating_version();
create trigger players_rating_version_upd after update on public.players
  for each row when (
    (old.display_name, old.display_name_he, old.avatar_path, old.avatar_version, old.status, old.auth_user_id, old.merged_into)
    is distinct from
    (new.display_name, new.display_name_he, new.avatar_path, new.avatar_version, new.status, new.auth_user_id, new.merged_into)
  ) execute function public.bump_rating_version();

create or replace function public.rating_state()
returns jsonb
language sql stable
set search_path = public
as $$
  select jsonb_build_object(
    'version', greatest(
      (select v from public.rating_version),
      (select updated_at from public.club_settings)
    ),
    'overdue', coalesce((
      select jsonb_agg(m.id) from public.matches m
       where m.status = 'pending' and m.auto_confirm_at <= now()
    ), '[]'::jsonb)
  );
$$;
