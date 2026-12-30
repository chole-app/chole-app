-- Private bucket for the full photo an avatar was cropped from, under the same path as the avatar itself.
-- No policies: only the server (service_role) can reach it, and it hands the player or an admin a short-lived
-- link. These files used to sit in the public avatars bucket, where anyone could work out their address.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatar-originals', 'avatar-originals', false, 204800, array['image/webp'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;
