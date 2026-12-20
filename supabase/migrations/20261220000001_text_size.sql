-- Text size gets a third step: 0 normal, 1 large, 2 extra large. Replaces large_text (copied over here;
-- the old column stays until the app no longer reads it, then a later migration can drop it).
alter table public.players
  add column text_size smallint not null default 0 check (text_size between 0 and 2);

update public.players set text_size = 1 where large_text;
