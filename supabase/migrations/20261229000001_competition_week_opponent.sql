-- A point for the first match against each opponent every week, also over the weekly and monthly limits.
-- Draw 3 is now everyone below draw 2, so draw3_places is no longer read (kept: the app version running
-- while this is applied still selects it).
alter table public.competition_settings
  add column week_opponent_points integer not null default 1 check (week_opponent_points between 0 and 20);
