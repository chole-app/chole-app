-- What one point is worth in shekels, the same for every prize and editable in Admin → Prizes. A prize's price
-- in points is worked out from its shekel value by the triggers below, whatever the caller sends, so the two
-- can't drift apart. Past redemptions keep the points they were made for.
alter table public.competition_settings
  add column ils_per_point numeric(5, 2) not null default 0.2 check (ils_per_point between 0.01 and 10);

alter table public.prizes
  drop constraint if exists prizes_cost_ils_check,
  drop constraint if exists prizes_points_cost_check,
  add constraint prizes_cost_ils_check check (cost_ils between 1 and 100000),
  add constraint prizes_points_cost_check check (points_cost >= 1);

create or replace function public.set_prize_points() returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.points_cost := greatest(1, round(new.cost_ils / (select ils_per_point from public.competition_settings where id = true)));
  return new;
end;
$$;

create trigger prizes_points before insert or update on public.prizes
  for each row execute function public.set_prize_points();

-- A new value of a point reprices every prize.
create or replace function public.reprice_prizes() returns trigger
language plpgsql
set search_path = public
as $$
begin
  update public.prizes set cost_ils = cost_ils where true;
  return null;
end;
$$;

create trigger competition_settings_reprice after update on public.competition_settings
  for each row when (old.ils_per_point is distinct from new.ils_per_point)
  execute function public.reprice_prizes();

update public.prizes set cost_ils = cost_ils where true;
