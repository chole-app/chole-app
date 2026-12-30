-- Players can dispute a match for a while after it was confirmed (by the opponent, automatically or by an
-- admin). The club sets how many hours; 0 turns it off.
alter table public.club_settings
  add column dispute_hours integer not null default 48 check (dispute_hours between 0 and 168);

-- When a player disputed the match. Kept after an admin resolves it: a match can be disputed only once.
alter table public.matches add column disputed_at timestamptz;

update public.matches m
   set disputed_at = m.updated_at
 where m.status = 'disputed'
    or m.dispute_reason is not null
    or exists (
      select 1 from public.admin_actions x
       where x.target_type = 'match' and x.target_id = m.id and x.action in ('match.resolve_confirm', 'match.resolve_void')
    );
