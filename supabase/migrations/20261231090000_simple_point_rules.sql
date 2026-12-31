-- Simpler points (PLAN.md §11b), decided 2026-12-31: points for playing in a week, for each different opponent that
-- week, for a first match ever, and for playing and beating someone rated above you. Nothing else and no limits:
-- match_points, win_points, first_opponent_points, weekly_limit and opponent_limit are no longer read.
create or replace function public.keep_past_month_rules() returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_old jsonb := jsonb_build_object(
    'first_ever_points', old.first_ever_points,
    'week_opponent_points', old.week_opponent_points,
    'week_points', old.week_points,
    'upset_points', old.upset_points,
    'upset_win_points', old.upset_win_points,
    'upset_gap', old.upset_gap
  );
  v_month date := to_date(old.first_month, 'YYYY-MM');
  v_current date := date_trunc('month', now() at time zone 'Asia/Jerusalem')::date;
begin
  if to_jsonb(new) @> v_old then
    return new; -- no scoring value changed
  end if;
  while v_month <= v_current loop
    if not new.month_rules ? to_char(v_month, 'YYYY-MM') then
      new.month_rules := new.month_rules || jsonb_build_object(to_char(v_month, 'YYYY-MM'), v_old);
    end if;
    v_month := (v_month + interval '1 month')::date;
  end loop;
  return new;
end;
$$;

alter table public.competition_settings
  alter column week_points set default 4,
  alter column week_opponent_points set default 2,
  alter column first_ever_points set default 2,
  alter column upset_points set default 1,
  alter column upset_win_points set default 1,
  alter column upset_gap set default 1;

-- The way of counting itself changed, so values kept for the old way mean nothing: the new ones apply from the start.
alter table public.competition_settings disable trigger user;
update public.competition_settings
  set week_points = 4, week_opponent_points = 2, first_ever_points = 2,
      upset_points = 1, upset_win_points = 1, upset_gap = 1, month_rules = '{}';
alter table public.competition_settings enable trigger user;
