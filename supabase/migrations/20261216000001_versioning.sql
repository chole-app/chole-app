-- Data version for the cached replay (PLAN.md §3 "Caching").
--
-- The replay snapshot is cached with tag 'ratings'. Server Actions invalidate it, but a cache entry can
-- still be stale (another server instance, a raw edit in Studio, a cron finalize). Every request runs
-- the tiny rating_state() query: if the version differs from the cached snapshot's, the request
-- recomputes from fresh data, so ratings are always correct and the cache is only a speed-up.

alter table public.players add column updated_at timestamptz not null default now();
alter table public.matches add column updated_at timestamptz not null default now();

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  return new;
end;
$$;

create trigger players_touch before update on public.players
  for each row execute function public.touch_updated_at();
create trigger matches_touch before update on public.matches
  for each row execute function public.touch_updated_at();

create index players_updated_at_idx on public.players (updated_at desc);
create index matches_updated_at_idx on public.matches (updated_at desc);

-- One round trip: the data version plus overdue pending matches (which count immediately, §3).
create or replace function public.rating_state()
returns jsonb
language sql stable
set search_path = public
as $$
  select jsonb_build_object(
    'version', greatest(
      (select max(updated_at) from public.players),
      (select max(updated_at) from public.matches)
    ),
    'overdue', coalesce((
      select jsonb_agg(m.id) from public.matches m
       where m.status = 'pending' and m.auto_confirm_at <= now()
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.rating_state() from public, anon, authenticated;
grant execute on function public.rating_state() to service_role;
