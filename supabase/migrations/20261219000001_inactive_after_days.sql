-- Days without a match before a player moves to the Inactive list (was a hard-coded 60).
alter table public.club_settings
  add column inactive_after_days integer not null default 60 check (inactive_after_days between 7 and 365);
