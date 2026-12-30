-- The club's business details, shown in the terms and the privacy policy. Entered in Admin → Settings, never
-- in the code: the repo is public. Empty = not shown. Separate from club_settings, whose updated_at is part of
-- the ladder's data version.
create table public.club_details (
  id               boolean primary key default true check (id),
  business_name_he text not null default '' check (char_length(business_name_he) <= 200),
  business_name_en text not null default '' check (char_length(business_name_en) <= 200),
  business_number  text not null default '' check (char_length(business_number) <= 200),
  address_he       text not null default '' check (char_length(address_he) <= 200),
  address_en       text not null default '' check (char_length(address_en) <= 200),
  email            text not null default '' check (char_length(email) <= 200),
  phone            text not null default '' check (char_length(phone) <= 200),
  updated_at       timestamptz not null default now()
);

insert into public.club_details (id) values (true);

create trigger club_details_touch before update on public.club_details
  for each row execute function public.touch_updated_at();

alter table public.club_details enable row level security;
revoke all on public.club_details from anon, authenticated;
grant select, update on public.club_details to service_role;
