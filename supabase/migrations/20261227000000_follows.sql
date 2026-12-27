-- Players can follow other players: followers are told when a followed player wins or loses a match.
-- Private: only the server reads this, and the app never shows a player who follows them.
create table public.follows (
  follower_id uuid not null references public.players (id) on delete cascade,
  followed_id uuid not null references public.players (id) on delete cascade,
  created_at  timestamptz not null default now(),
  primary key (follower_id, followed_id),
  check (follower_id <> followed_id)
);
create index follows_followed_idx on public.follows (followed_id);

alter table public.follows enable row level security;
revoke all on public.follows from anon, authenticated;
grant select, insert, update, delete on public.follows to service_role;

-- When a profile is merged into another (merge_players), its follows move along, both ways.
create or replace function public.move_follows_on_merge() returns trigger
language plpgsql security definer
set search_path = public
as $$
begin
  insert into public.follows (follower_id, followed_id, created_at)
  select case when follower_id = new.id then new.merged_into else follower_id end,
         case when followed_id = new.id then new.merged_into else followed_id end,
         created_at
    from public.follows
   where (follower_id = new.id and followed_id <> new.merged_into)
      or (followed_id = new.id and follower_id <> new.merged_into)
  on conflict do nothing;
  delete from public.follows where follower_id = new.id or followed_id = new.id;
  return null;
end;
$$;
revoke all on function public.move_follows_on_merge() from public, anon, authenticated;

create trigger players_move_follows after update of merged_into on public.players
  for each row when (old.merged_into is null and new.merged_into is not null)
  execute function public.move_follows_on_merge();
