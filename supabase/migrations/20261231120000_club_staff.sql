-- Club staff is a setting of the player (Admin > Players), no longer a list in the prize settings. Staff don't get
-- badges or highlights. They earn prize points like everyone, but can't redeem prizes.
alter table public.players add column club_staff boolean not null default false;

-- Everyone on the old list, or the profile they were merged into (merges are always one hop).
update public.players p
   set club_staff = true
  from public.competition_settings s
  join public.players listed on listed.id = any(s.excluded_players)
 where p.id = coalesce(listed.merged_into, listed.id);

-- Not dropped: the version of the app that is live while this runs still reads it.
comment on column public.competition_settings.excluded_players is 'Unused since 2026-12-31: see players.club_staff.';

-- When a profile is merged into another (merge_players), being staff moves along.
create or replace function public.keep_staff_on_merge() returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  update public.players set club_staff = true where id = new.merged_into and not club_staff;
  return null;
end;
$$;
revoke all on function public.keep_staff_on_merge() from public, anon, authenticated;

create trigger players_keep_staff after update of merged_into on public.players
  for each row when (old.merged_into is null and new.merged_into is not null and new.club_staff)
  execute function public.keep_staff_on_merge();

-- club_staff is one of the public player columns now (PLAYER_COLUMNS), so changing it must refresh the ratings snapshot.
drop trigger players_rating_version_upd on public.players;
create trigger players_rating_version_upd after update on public.players
  for each row when (
    (old.display_name, old.display_name_he, old.avatar_path, old.avatar_version, old.status, old.auth_user_id, old.merged_into, old.club_staff)
    is distinct from
    (new.display_name, new.display_name_he, new.avatar_path, new.avatar_version, new.status, new.auth_user_id, new.merged_into, new.club_staff)
  ) execute function public.bump_rating_version();

-- redeem_prize as in 20261230210000, with the staff check on the player.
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

  select monthly_budget_ils
    into v_settings
    from public.competition_settings
    where id = true;

  if exists (select 1 from public.players where id = p_player_id and club_staff) then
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
