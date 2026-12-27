import { ActionError } from "./auth";
import { avatarOriginalPath, avatarOwnPath, db } from "./db";

// Photo storage shared by "my photo" (actions/profile) and an admin changing a player's photo (actions/admin).
// Callers must check who is asking first.

export interface AvatarUploadUrls {
  avatar: string;
  original: string | null;
}

/**
 * Signed upload URLs for one player's own files: the cropped photo and, with `original`, the full photo it
 * was cropped from (so the crop can be changed later). One call, so the client can upload both at once.
 */
export async function signAvatarUploads(playerId: string, original: boolean): Promise<AvatarUploadUrls> {
  const sign = async (path: string) => {
    const { data, error } = await db().storage.from("avatars").createSignedUploadUrl(path, { upsert: true });
    if (error || !data) throw new Error(error?.message ?? "no signed url");
    return data.signedUrl;
  };
  const [avatar, orig] = await Promise.all([
    sign(avatarOwnPath(playerId)),
    // Best effort: without it, a later "Edit photo" just starts from the cropped photo.
    original ? sign(avatarOriginalPath(playerId)).catch(() => null) : null,
  ]);
  return { avatar, original: orig };
}

/** Points the profile at the uploaded file; deletes an inherited file it replaced. */
export async function commitAvatar(player: { id: string; avatarPath: string | null; avatarVersion: number }) {
  const path = avatarOwnPath(player.id);
  // The bucket enforces size/type; make sure the upload actually landed.
  const { data: list } = await db().storage.from("avatars").list("players", { search: `${player.id}.webp` });
  if (!list?.some((f) => f.name === `${player.id}.webp`)) throw new ActionError("upload_missing");
  if (player.avatarPath && player.avatarPath !== path) await db().storage.from("avatars").remove([player.avatarPath]);
  const next = { avatar_path: path, avatar_version: player.avatarVersion + 1 };
  const { error } = await db().from("players").update(next).eq("id", player.id);
  if (error) throw new Error(error.message);
  return next;
}
