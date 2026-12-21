-- Auto-confirm windows (in hours) for newly logged or edited matches, depending on whether the
-- receiver (opponent who has to confirm/dispute) lost or won the match (was a hard-coded 24 h).
alter table public.club_settings
  add column confirm_hours_loser  integer not null default 4 check (confirm_hours_loser between 1 and 168),
  add column confirm_hours_winner integer not null default 2 check (confirm_hours_winner between 1 and 168);
