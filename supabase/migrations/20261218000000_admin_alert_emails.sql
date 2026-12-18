-- Admin alert emails: admins get an email when someone signs up and when an imported or
-- admin-added player logs in for the first time. Their own switch, separate from
-- email_notifications (settings, or the unsubscribe link in each alert email).
alter table public.players
  add column admin_alert_emails boolean not null default true;

-- admin_match_emails: admins get an email each time a player logs a match. Its own switch too.
alter table public.players
  add column admin_match_emails boolean not null default true;
