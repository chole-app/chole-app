-- How many times one player can redeem a prize in a calendar month (empty = no limit), next to the limits per
-- year and ever. Additive: the app version running while this is applied ignores it.
alter table public.prizes
  add column per_user_month_limit integer null check (per_user_month_limit is null or per_user_month_limit >= 1);

-- redeem_prize as in 20261230120000, plus the check of per_user_month_limit.
create or replace function public.redeem_prize(
  p_player_id uuid,
  p_prize_id uuid,
  p_month text,
  p_year integer,
  p_earned_points integer,
  p_merged_player_ids uuid[]
) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_settings record;
  v_prize record;
  v_budget_used integer;
  v_monthly_used integer;
  v_user_month_used integer;
  v_user_year_used integer;
  v_user_lifetime_used integer;
  v_spent integer;
  v_redemption_id uuid;
begin
  perform pg_advisory_xact_lock(hashtext('chole_prize_redeem'));

  select monthly_budget_ils, excluded_players
    into v_settings
    from public.competition_settings
    where id = true;

  if p_player_id = any(v_settings.excluded_players) or (v_settings.excluded_players && p_merged_player_ids) then
    raise exception 'not_allowed';
  end if;

  select *
    into v_prize
    from public.prizes
    where id = p_prize_id
      and not archived
      and (paused_month is null or paused_month <> p_month);

  if not found then
    raise exception 'prize_unavailable';
  end if;

  select coalesce(sum(cost_ils), 0)
    into v_budget_used
    from public.prize_redemptions
    where month = p_month
      and status <> 'cancelled';

  if v_budget_used + v_prize.cost_ils > v_settings.monthly_budget_ils then
    raise exception 'budget_exhausted';
  end if;

  if v_prize.monthly_limit is not null then
    select count(*)
      into v_monthly_used
      from public.prize_redemptions
      where prize_id = p_prize_id
        and month = p_month
        and status <> 'cancelled';

    if v_monthly_used >= v_prize.monthly_limit then
      raise exception 'out_of_stock';
    end if;
  end if;

  if v_prize.per_user_year_limit is not null then
    select count(*)
      into v_user_year_used
      from public.prize_redemptions
      where prize_id = p_prize_id
        and player_id = any(p_merged_player_ids)
        and year = p_year
        and status <> 'cancelled';

    if v_user_year_used >= v_prize.per_user_year_limit then
      raise exception 'user_year_limit';
    end if;
  end if;

  if v_prize.per_user_month_limit is not null then
    select count(*)
      into v_user_month_used
      from public.prize_redemptions
      where prize_id = p_prize_id
        and player_id = any(p_merged_player_ids)
        and month = p_month
        and status <> 'cancelled';

    if v_user_month_used >= v_prize.per_user_month_limit then
      raise exception 'user_month_limit';
    end if;
  end if;

  if v_prize.per_user_lifetime_limit is not null then
    select count(*)
      into v_user_lifetime_used
      from public.prize_redemptions
      where prize_id = p_prize_id
        and player_id = any(p_merged_player_ids)
        and status <> 'cancelled';

    if v_user_lifetime_used >= v_prize.per_user_lifetime_limit then
      raise exception 'user_lifetime_limit';
    end if;
  end if;

  select coalesce(sum(points_cost), 0)
    into v_spent
    from public.prize_redemptions
    where player_id = any(p_merged_player_ids)
      and year = p_year
      and status <> 'cancelled';

  if p_earned_points - v_spent < v_prize.points_cost then
    raise exception 'insufficient_points';
  end if;

  insert into public.prize_redemptions (
    prize_id, player_id, month, year, points_cost, cost_ils, prize_name_en, prize_name_he, status
  ) values (
    p_prize_id, p_player_id, p_month, p_year, v_prize.points_cost, v_prize.cost_ils, v_prize.name_en, v_prize.name_he, 'pending'
  )
  returning id into v_redemption_id;

  return v_redemption_id;
end;
$$;
