-- Email notifications (PLAN.md §10).
-- email_notifications: the player's on/off switch (settings, or the unsubscribe link in every email).
-- inactivity_warned_for: the last-played date we already sent a "play soon or drop off the ladder"
--   warning for, so each idle stretch is warned about once.
alter table public.players
  add column email_notifications   boolean not null default true,
  add column inactivity_warned_for date;
