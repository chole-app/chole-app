import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

// Service-role client: bypasses RLS. Only ever imported by server code (PLAN.md §2 "Data access").
let client: SupabaseClient | null = null;

export function db(): SupabaseClient {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SECRET_KEY;
    if (!url || !key) throw new Error("Supabase env vars are missing (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SECRET_KEY)");
    client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  }
  return client;
}

/** A player's own photo (256×256, what everyone sees). */
export const avatarOwnPath = (id: string) => `players/${id}.webp`;
/** Private bucket with the full photo (downscaled) an avatar was cropped from, under the avatar's own path. */
export const AVATAR_ORIGINALS = "avatar-originals";

export const avatarUrl = (path: string | null, version: number) =>
  path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/avatars/${path}?v=${version}` : null;

export const prizeImagePath = (id: string) => `${id}.webp`;

export const prizeImageUrl = (path: string | null, version: number) =>
  path ? `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/prizes/${path}?v=${version}` : null;
