-- Club-wide settings the admins can change (one row). For now: how many rated matches a player needs
-- before they leave "Provisional" and get a rank on the ladder (was a hard-coded 5).
create table public.club_settings (
  id                  boolean primary key default true check (id),
  provisional_matches integer not null default 3 check (provisional_matches between 1 and 20),
  updated_at          timestamptz not null default now()
);

insert into public.club_settings (id) values (true);

create trigger club_settings_touch before update on public.club_settings
  for each row execute function public.touch_updated_at();

alter table public.club_settings enable row level security;
revoke all on public.club_settings from anon, authenticated;
grant select, update on public.club_settings to service_role;

-- The settings change the ladder, so they are part of the cached replay's data version.
create or replace function public.rating_state()
returns jsonb
language sql stable
set search_path = public
as $$
  select jsonb_build_object(
    'version', greatest(
      (select max(updated_at) from public.players),
      (select max(updated_at) from public.matches),
      (select max(updated_at) from public.club_settings)
    ),
    'overdue', coalesce((
      select jsonb_agg(m.id) from public.matches m
       where m.status = 'pending' and m.auto_confirm_at <= now()
    ), '[]'::jsonb)
  );
$$;
