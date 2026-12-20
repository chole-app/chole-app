-- How much a best of 5 / best of 7 counts compared with a best of 3, in percent (best of 3 is always 100).
-- Applied inside the Glicko-2 update as the weight of the result (a 150% match counts like 1.5 matches).
alter table public.club_settings
  add column bo5_weight_pct integer not null default 125 check (bo5_weight_pct between 100 and 300),
  add column bo7_weight_pct integer not null default 150 check (bo7_weight_pct between 100 and 300);
