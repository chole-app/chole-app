-- "I'm here": a player says they are at the club. One row per player, overwritten each time, so there is no
-- history of who was at the club when; the daily cron deletes old rows.
create table public.check_ins (
  player_id     uuid primary key references public.players (id) on delete cascade,
  checked_in_at timestamptz not null default now(),
  until         timestamptz not null,
  -- "I left": also hides matches the player had before leaving.
  left_at       timestamptz
);
create index check_ins_until_idx on public.check_ins (until);

alter table public.check_ins enable row level security;
revoke all on public.check_ins from anon, authenticated;
grant select, insert, update, delete on public.check_ins to service_role;
