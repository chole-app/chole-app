"use client";

import { Camera } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { ButtonLoading } from "@/components/ping-pong-loader";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import { uploadAvatar } from "@/lib/avatar-upload";
import type { CropRect } from "@/lib/push-client";
import { localizedPath } from "@/lib/site";
import { errorText } from "../matches/[id]/match-actions";

// `loading` gives it a Suspense boundary of its own: without one, the first load hides the whole page for a
// moment, which runs the clean-up below and drops the picked photo.
const AvatarCropDialog = dynamic(() => import("@/components/avatar-crop-dialog").then((m) => m.AvatarCropDialog), {
  loading: () => null,
});

function PhotoButtons({ hasPhoto, onDone }: { hasPhoto: boolean; onDone: () => void }) {
  const { t } = useT();
  const fileRef = useRef<HTMLInputElement>(null);
  const [cropping, setCropping] = useState<File | null>(null);
  // <Activity> keeps the page mounted after leaving it: don't come back to an open crop dialog.
  useLayoutEffect(() => () => setCropping(null), []);
  const [pending, start] = useTransition();

  const upload = (file: File, crop: CropRect) =>
    start(async () => {
      setCropping(null);
      const r = await uploadAvatar(file, crop, { fresh: true });
      if (!r) return;
      if (!r.ok) return void toast.error(errorText(t, r.error));
      toast.success(t.settings.photoUpdated);
      onDone();
    });

  return (
    <div className="space-y-2">
      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) setCropping(f);
          e.target.value = "";
        }}
      />
      <Button className="h-12 w-full text-base" disabled={pending} onClick={() => fileRef.current?.click()}>
        {pending ? (
          <ButtonLoading />
        ) : (
          <>
            <Camera className="size-5" aria-hidden />
            {hasPhoto ? t.settings.changePhoto : t.welcome.photoAdd}
          </>
        )}
      </Button>
      <Button variant="outline" className="h-12 w-full text-base" disabled={pending} onClick={onDone}>
        {hasPhoto ? t.hello.continue : t.welcome.photoSkip}
      </Button>
      {cropping && <AvatarCropDialog file={cropping} onCancel={() => setCropping(null)} onCrop={upload} />}
    </div>
  );
}

/** Last step of sign-up (/welcome/photo): an optional photo, then on to `next`. */
export function SignupPhoto({ id, name, avatarUrl, next }: { id: string; name: string; avatarUrl: string | null; next: string }) {
  const { t, locale } = useT();
  const router = useRouter();
  return (
    <div className="mx-auto max-w-sm space-y-6 pt-6">
      <div className="flex flex-col items-center gap-3 text-center">
        <PlayerAvatar id={id} name={name} url={avatarUrl} size={112} priority />
        <h1 className="text-2xl font-bold">{t.welcome.photoTitle}</h1>
        <p className="text-muted-foreground">{t.welcome.photoHint}</p>
      </div>
      <PhotoButtons hasPhoto={!!avatarUrl} onDone={() => router.replace(localizedPath(locale, next))} />
    </div>
  );
}

/** On /hello (imported players): asks for a photo if there is none, then shows what comes next. */
export function PhotoStep({ needed, children }: { needed: boolean; children: React.ReactNode }) {
  const { t } = useT();
  const [done, setDone] = useState(false);
  if (!needed || done) return children;
  return (
    <div className="space-y-4">
      <div className="space-y-1 text-center">
        <h2 className="text-lg font-semibold">{t.welcome.photoTitle}</h2>
        <p className="text-sm text-muted-foreground">{t.welcome.photoHint}</p>
      </div>
      <PhotoButtons hasPhoto={false} onDone={() => setDone(true)} />
    </div>
  );
}
