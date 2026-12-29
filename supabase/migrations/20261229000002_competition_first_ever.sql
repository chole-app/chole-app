-- Points for the first match ever between two players, also over the limits.
-- opponent_limit now counts matches against the same opponent per week (it was per month); same column.
alter table public.competition_settings
  add column first_ever_points integer not null default 2 check (first_ever_points between 0 and 20);
