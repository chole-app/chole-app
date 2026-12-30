"use client";

import dynamic from "next/dynamic";
import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import { uploadAvatar } from "@/lib/avatar-upload";
import type { CropRect } from "@/lib/push-client";

// Only needed once a photo is picked: load it then, not with the page.
// `loading` gives it a Suspense boundary of its own: without one, the first load hides the whole page for a
// moment, which runs the clean-up below and drops the picked photo.
const AvatarCropDialog = dynamic(() => import("@/components/avatar-crop-dialog").then((m) => m.AvatarCropDialog), {
  loading: () => null,
});

/** A player's photo with buttons to pick a new one or change its crop: for your own photo, or any player's as an admin. */
export function AvatarEditor({
  id,
  name,
  avatarUrl,
  originalUrl,
  asAdmin = false,
  errorText,
  children,
}: {
  id: string;
  name: string;
  avatarUrl: string | null;
  /** The full photo the avatar was cropped from, if kept (to change the crop). */
  originalUrl: string | null;
  /** Changes player `id`'s photo with admin rights, instead of the signed-in player's own. */
  asAdmin?: boolean;
  errorText: (code: string) => string;
  /** More buttons, after these. */
  children?: React.ReactNode;
}) {
  const { t } = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  /** A photo waiting in the crop dialog; `fresh` = newly picked (its full version gets kept too). */
  const [cropping, setCropping] = useState<{ file: File; fresh: boolean } | null>(null);
  // <Activity> keeps the page mounted after leaving it: don't come back to an open crop dialog.
  useLayoutEffect(() => () => setCropping(null), []);

  /** Change the crop of the current photo: from the kept full photo, or else the avatar itself. */
  const editPhoto = () =>
    start(async () => {
      for (const url of [originalUrl, avatarUrl]) {
        if (!url) continue;
        try {
          const res = await fetch(url, { mode: "cors" });
          if (!res.ok) continue;
          const blob = await res.blob();
          return void setCropping({ file: new File([blob], "photo.webp", { type: blob.type }), fresh: false });
        } catch {}
      }
      toast.error(t.common.error);
    });

  const upload = (file: File, crop: CropRect) =>
    start(async () => {
      const fresh = cropping?.fresh ?? true;
      setCropping(null);
      const r = await uploadAvatar(file, crop, { fresh, playerId: asAdmin ? id : undefined });
      if (!r) return;
      if (!r.ok) return void toast.error(errorText(r.error));
      toast.success(t.settings.photoUpdated);
    });

  return (
    <section className="flex items-center gap-4">
      <PlayerAvatar key={avatarUrl} id={id} name={name} url={avatarUrl} size={64} />
      <div className="flex flex-wrap gap-2">
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) setCropping({ file: f, fresh: true });
            e.target.value = "";
          }}
        />
        <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => fileRef.current?.click()}>
          {avatarUrl ? t.settings.changePhoto : t.welcome.photoAdd}
        </Button>
        {avatarUrl && (
          <Button type="button" size="sm" variant="outline" disabled={pending} onClick={editPhoto}>
            {t.settings.editPhoto}
          </Button>
        )}
        {children}
      </div>
      {cropping && <AvatarCropDialog file={cropping.file} onCancel={() => setCropping(null)} onCrop={upload} />}
    </section>
  );
}
