-- A change to how points are earned starts on the 1st of the next month: the current month (once the prizes have
-- started) now keeps its values too, like the finished months, so points already earned never go down.
-- Before the first month a change still applies right away. As in 20261230200000, with <= instead of <.
create or replace function public.keep_past_month_rules() returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_old jsonb := jsonb_build_object(
    'match_points', old.match_points,
    'win_points', old.win_points,
    'first_opponent_points', old.first_opponent_points,
    'first_ever_points', old.first_ever_points,
    'week_opponent_points', old.week_opponent_points,
    'week_points', old.week_points,
    'upset_points', old.upset_points,
    'upset_win_points', old.upset_win_points,
    'upset_gap', old.upset_gap,
    'weekly_limit', old.weekly_limit,
    'opponent_limit', old.opponent_limit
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
