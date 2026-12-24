-- The uncertainty (Glicko-2 rating deviation, RD) every player starts with (was a fixed 350). Lower means a
-- newcomer's first matches move them less. Changing it recalculates every rating from the match history.
-- The ceiling for uncertainty that grows while a player is idle stays at 350.
alter table public.club_settings
  add column starting_rd integer not null default 350 check (starting_rd between 50 and 350);
