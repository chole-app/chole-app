-- Points-redeemable Prize Store with hard monthly club budget cap, per-item monthly supply,
-- per-user yearly/lifetime limits, monthly active/paused toggle, and prize images.
-- Non-destructive: keeps competition_draws and existing columns intact.

alter table public.competition_settings
  add column if not exists monthly_budget_ils integer not null default 300
    check (monthly_budget_ils between 0 and 100000);

-- Public bucket for prize images (1 MB max, webp/png/jpeg).
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('prizes', 'prizes', true, 1048576, array['image/webp', 'image/png', 'image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create table public.prizes (
  id                      uuid primary key default gen_random_uuid(),
  name_en                 text not null check (char_length(trim(name_en)) > 0),
  name_he                 text not null check (char_length(trim(name_he)) > 0),
  description_en          text not null default '',
  description_he          text not null default '',
  cost_ils                integer not null check (cost_ils between 0 and 100000),
  points_cost             integer not null check (points_cost between 1 and 100000),
  monthly_limit           integer null check (monthly_limit is null or monthly_limit >= 0),
  per_user_year_limit     integer null check (per_user_year_limit is null or per_user_year_limit >= 1),
  per_user_lifetime_limit integer null check (per_user_lifetime_limit is null or per_user_lifetime_limit >= 1),
  paused_month            text null check (paused_month is null or paused_month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  archived                boolean not null default false,
  sort_order              integer not null default 0,
  image_path              text null,
  image_version           integer not null default 0,
  created_at              timestamptz not null default now(),
  updated_at              timestamptz not null default now()
);

create trigger prizes_touch before update on public.prizes
  for each row execute function public.touch_updated_at();

-- Seed the 5 initial prizes if the table is empty.
insert into public.prizes (name_en, name_he, cost_ils, points_cost, monthly_limit, per_user_year_limit, per_user_lifetime_limit, sort_order)
select * from (values
  ('₪10 drink', 'משקה ₪10', 10, 35, 5, null::integer, null::integer, 10),
  ('₪20 drink', 'משקה ₪20', 20, 70, 3, null::integer, null::integer, 20),
  ('Chole T-Shirt', 'חולצת צ''ולה', 50, 180, 2, null::integer, 1, 30),
  ('₪100 off a table tennis racket', 'קופון ₪100 למחבט פינג פונג', 100, 320, 1, 1, null::integer, 40),
  ('50% off monthly membership', '50% הנחה למנוי חודשי', 160, 550, 1, 1, null::integer, 50)
) as v(name_en, name_he, cost_ils, points_cost, monthly_limit, per_user_year_limit, per_user_lifetime_limit, sort_order)
where not exists (select 1 from public.prizes);

create table public.prize_redemptions (
  id             uuid primary key default gen_random_uuid(),
  prize_id       uuid not null references public.prizes (id) on delete restrict,
  player_id      uuid not null references public.players (id) on delete cascade,
  month          text not null check (month ~ '^20[0-9]{2}-(0[1-9]|1[0-2])$'),
  year           integer not null check (year between 2020 and 2100),
  points_cost    integer not null check (points_cost >= 1),
  cost_ils       integer not null check (cost_ils >= 0),
  prize_name_en  text not null,
  prize_name_he  text not null,
  status         text not null default 'pending' check (status in ('pending', 'delivered', 'cancelled')),
  redeemed_at    timestamptz not null default now(),
  handled_by     uuid references public.players (id) on delete set null,
  handled_at     timestamptz null
);

create index prize_redemptions_month_status_idx on public.prize_redemptions (month, status);
create index prize_redemptions_player_year_status_idx on public.prize_redemptions (player_id, year, status);
create index prize_redemptions_prize_month_status_idx on public.prize_redemptions (prize_id, month, status);

alter table public.prizes enable row level security;
alter table public.prize_redemptions enable row level security;
revoke all on public.prizes, public.prize_redemptions from anon, authenticated;
grant select, insert, update on public.prizes, public.prize_redemptions to service_role;

-- Atomic prize redemption with advisory lock to enforce monthly budget, stock, per-user limits, and yearly points balance.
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

revoke all on function public.redeem_prize(uuid, uuid, text, integer, integer, uuid[]) from public, anon, authenticated;
grant execute on function public.redeem_prize(uuid, uuid, text, integer, integer, uuid[]) to service_role;
