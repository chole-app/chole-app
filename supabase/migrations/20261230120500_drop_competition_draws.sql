-- Remove leftovers from the old raffle/draws prizes system.

drop table if exists public.competition_draws;

alter table public.competition_settings
  drop column if exists draw1_places,
  drop column if exists draw2_places,
  drop column if exists draw3_places,
  drop column if exists rest_months,
  drop column if exists membership_discount_pct,
  drop column if exists drinks_ils,
  drop column if exists replacement_ils;
