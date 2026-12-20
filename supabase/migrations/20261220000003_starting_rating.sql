-- The rating every player starts at (was a fixed 1500). Changing it shifts every rating by the same amount.
alter table public.club_settings
  add column starting_rating integer not null default 1500 check (starting_rating between 100 and 3000);
