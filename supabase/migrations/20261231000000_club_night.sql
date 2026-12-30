-- The Monday CholeX night reminder (PLAN.md §10). One row, edited in Admin → Settings. Separate from
-- club_settings, whose updated_at is part of the ladder's data version.
create table public.club_night (
  id           boolean primary key default true check (id),
  enabled      boolean not null default true,
  -- "HH:MM" at the club. After the last hour the reminder can go out, so "tonight" is always still ahead.
  start_time   text not null default '18:30' check (start_time ~ '^(1[4-9]|2[0-3]):[0-5][0-9]$'),
  -- The Monday the reminder last went out for: claimed before sending, so two runs can't both send.
  last_sent_on date,
  updated_at   timestamptz not null default now()
);
insert into public.club_night (id) values (true);

create trigger club_night_touch before update on public.club_night
  for each row execute function public.touch_updated_at();

alter table public.club_night enable row level security;
revoke all on public.club_night from anon, authenticated;
grant select, update on public.club_night to service_role;

-- Mondays with no CholeX night (holidays, club closed): no reminder.
create table public.club_night_skips (
  day date primary key check (extract(isodow from day) = 1)
);
alter table public.club_night_skips enable row level security;
revoke all on public.club_night_skips from anon, authenticated;
grant select, insert, delete on public.club_night_skips to service_role;

-- The player's own switch, separate from their match notifications.
alter table public.players
  add column club_night_reminders boolean not null default true;
