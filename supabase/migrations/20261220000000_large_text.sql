-- Text size: players who see poorly can turn on large text (Settings). Follows them to every device.
alter table public.players
  add column large_text boolean not null default false;
