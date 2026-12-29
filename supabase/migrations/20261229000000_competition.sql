-- Monthly competition (PLAN.md §11b). Points are computed from the matches, never stored, until an admin runs
-- the month's draws: then the final table is kept as it was, so later edits can't change a drawn month.

-- One row, edited in Admin → Competition. Separate from club_settings, whose updated_at is part of the
-- ladder's data version: changing a prize must not reload every rating.
create table public.competition_settings (
  id                      boolean primary key default true check (id),
  -- Off: only admins see the competition.
  visible                 boolean not null default false,
  first_month             text not null default '2027-01' check (first_month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  match_points            integer not null default 2  check (match_points between 0 and 20),
  win_points              integer not null default 1  check (win_points between 0 and 20),
  first_opponent_points   integer not null default 2  check (first_opponent_points between 0 and 20),
  week_points             integer not null default 2  check (week_points between 0 and 20),
  upset_points            integer not null default 2  check (upset_points between 0 and 20),
  upset_gap               integer not null default 50 check (upset_gap between 1 and 1000),
  weekly_limit            integer not null default 3  check (weekly_limit between 1 and 50),
  opponent_limit          integer not null default 2  check (opponent_limit between 1 and 50),
  draw1_places            integer not null default 3  check (draw1_places between 1 and 50),
  draw2_places            integer not null default 4  check (draw2_places between 1 and 50),
  draw3_places            integer not null default 5  check (draw3_places between 1 and 50),
  rest_months             integer not null default 1  check (rest_months between 0 and 12),
  membership_discount_pct integer not null default 50 check (membership_discount_pct between 1 and 100),
  drinks_ils              integer not null default 30 check (drinks_ils between 1 and 1000),
  replacement_ils         integer not null default 50 check (replacement_ils between 1 and 1000),
  -- Club staff: they don't compete, but matches against them count.
  excluded_players        uuid[] not null default '{}',
  updated_at              timestamptz not null default now()
);

insert into public.competition_settings (id) values (true);

create trigger competition_settings_touch before update on public.competition_settings
  for each row execute function public.touch_updated_at();

-- One row per drawn month. The primary key makes a second draw of the same month impossible.
create table public.competition_draws (
  month     text primary key check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  -- The settings and the final table (with every match's points) at the moment of the draw.
  config    jsonb not null,
  standings jsonb not null,
  -- [{ draw, playerId, place, points, prize }]
  winners   jsonb not null,
  drawn_by  uuid references public.players (id) on delete set null,
  drawn_at  timestamptz not null default now()
);

alter table public.competition_settings enable row level security;
alter table public.competition_draws enable row level security;
revoke all on public.competition_settings, public.competition_draws from anon, authenticated;
grant select, update on public.competition_settings to service_role;
grant select, insert, update on public.competition_draws to service_role;
