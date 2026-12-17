-- The server talks to the database only as service_role (RLS stays deny-all for everyone else).
-- New hosted projects don't grant Data API roles access to new tables automatically, so grant it explicitly.
grant usage on schema public to service_role;
grant select, insert, update, delete on public.players, public.matches, public.external_results,
  public.push_subscriptions, public.admin_actions to service_role;
grant usage, select on all sequences in schema public to service_role;
