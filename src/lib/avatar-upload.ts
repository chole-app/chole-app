import type { ActionResult } from "@/server/auth";
import { adminAvatarCommit, adminAvatarOriginalUrl, adminAvatarUploadUrls } from "@/server/actions/admin";
import { avatarCommit, avatarOriginalUrl, avatarUploadUrls } from "@/server/actions/profile";
import { reloadIfStaleAction, runAction } from "./action-client";
import { type CropRect, toAvatarWebp, toOriginalWebp } from "./push-client";

/** Photo cache lifetime in seconds: a year, since the photo address carries ?v=<version>. */
const AVATAR_MAX_AGE = 31_536_000;

/** PUT a file to a signed upload URL. */
const put = (signedUrl: string, blob: Blob, maxAge: number) =>
  fetch(signedUrl, {
    method: "PUT",
    headers: { "content-type": blob.type, "x-upsert": "true", "cache-control": `max-age=${maxAge}` },
    body: blob,
  });

/** A short-lived link to the private full photo of the signed-in player, or of `playerId` for an admin; null if none. */
export async function originalPhotoUrl(playerId?: string): Promise<string | null> {
  const r = await runAction(() => (playerId ? adminAvatarOriginalUrl(playerId) : avatarOriginalUrl()));
  return r?.ok ? r.data : null;
}

/**
 * Saves a photo, cropped; `fresh` = newly picked, so its full version is kept too. It's the signed-in
 * player's own photo, or `playerId`'s when an admin changes it.
 */
export async function uploadAvatar(
  file: File,
  crop: CropRect,
  { fresh, playerId }: { fresh: boolean; playerId?: string },
): Promise<ActionResult | null> {
  try {
    // Both encodes, the signed URLs and both uploads run at the same time. The full photo is best
    // effort: without it, a later "Edit photo" just starts from the cropped photo.
    const [blob, original, urls] = await Promise.all([
      toAvatarWebp(file, crop),
      fresh ? toOriginalWebp(file).catch(() => null) : null,
      playerId ? adminAvatarUploadUrls(playerId, fresh) : avatarUploadUrls(fresh),
    ]);
    if (!urls.ok) return urls;
    const [res] = await Promise.all([
      put(urls.data.avatar, blob, AVATAR_MAX_AGE),
      original && urls.data.original ? put(urls.data.original, original, 0).catch(() => null) : null,
    ]);
    if (!res.ok) return { ok: false, error: "unknown" };
    return await (playerId ? adminAvatarCommit(playerId) : avatarCommit());
  } catch (err) {
    if (reloadIfStaleAction(err)) return null;
    console.error(err);
    return { ok: false, error: "unknown" };
  }
}
