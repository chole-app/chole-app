"use client";

import { Settings } from "lucide-react";
import dynamic from "next/dynamic";
import { useEffect, useLayoutEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { LangToggle } from "@/components/lang-toggle";
import { applyTextSize, TEXT_SIZES, type TextSize } from "@/lib/text-size";
import { PlayerAvatar } from "@/components/player-avatar";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { PhoneInput, phoneForInput } from "@/components/contact-inputs";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import {
  currentSubscription,
  pushSupport,
  type PushSupport,
  subscribePush,
  toAvatarWebp,
  toOriginalWebp,
  type CropRect,
  unsubscribePush,
} from "@/lib/push-client";
import { signOut } from "@/server/actions/auth";
import {
  avatarCommit,
  avatarRemove,
  avatarUploadUrls,
  deletePushSubscription,
  savePushSubscription,
  setAdminEmails,
  setEmailNotifications,
  setTextSize,
  updateMyProfile,
} from "@/server/actions/profile";
import { errorText } from "../../matches/[id]/match-actions";

// Only needed once a photo is picked: load it then, not with the profile page.
const AvatarCropDialog = dynamic(() => import("@/components/avatar-crop-dialog").then((m) => m.AvatarCropDialog));

/** Photo cache lifetime in seconds: a year, since the photo address carries ?v=<version>. */
const AVATAR_MAX_AGE = 31_536_000;

export interface MyProfile {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  phone: string | null;
  avatarUrl: string | null;
  /** The full photo the avatar was cropped from, if kept (to change the crop). */
  originalUrl: string | null;
  email: string | null;
  emailNotifications: boolean;
  textSize: TextSize;
  /** Admins only (null for players): emails about sign-ups and first logins, and about logged matches. */
  admin: { alerts: boolean; matches: boolean } | null;
}

export function SettingsSheet({ me }: { me: MyProfile }) {
  const { t, locale, name } = useT();
  const [open, setOpen] = useState(false);
  const [nameEn, setNameEn] = useState(me.displayName);
  const [nameHe, setNameHe] = useState(me.displayNameHe ?? "");
  const [phone, setPhone] = useState(phoneForInput(me.phone));
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const [support, setSupport] = useState<PushSupport | null>(null);
  const [pushOn, setPushOn] = useState(false);
  const [emailOn, setEmailOn] = useState(me.emailNotifications);
  const [textSize, setSize] = useState<TextSize>(me.textSize);
  const [adminOn, setAdminOn] = useState(me.admin?.alerts ?? false);
  const [adminMatchesOn, setAdminMatchesOn] = useState(me.admin?.matches ?? false);
  useEffect(() => {
    if (!open) return;
    let alive = true;
    void (async () => {
      const s = pushSupport();
      const sub = s === "supported" ? await currentSubscription() : null;
      if (!alive) return;
      setSupport(s);
      setPushOn(!!sub);
    })();
    return () => {
      alive = false;
    };
  }, [open]);

  const save = () =>
    start(async () => {
      const r = await updateMyProfile({
        displayName: nameEn,
        displayNameHe: nameHe,
        phone,
      });
      if (!r.ok) return void toast.error(errorText(t, r.error));
      toast.success(t.settings.saved);
    });

  /** A photo waiting in the crop dialog; `fresh` = newly picked (its full version gets kept too). */
  const [cropping, setCropping] = useState<{ file: File; fresh: boolean } | null>(null);
  useLayoutEffect(
    () => () => {
      setOpen(false);
      setCropping(null);
    },
    [],
  );

  /** Change the crop of the current photo: from the kept full photo, or else the avatar itself. */
  const editPhoto = () =>
    start(async () => {
      for (const url of [me.originalUrl, me.avatarUrl]) {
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

  /** PUT a file to a signed upload URL. */
  const put = async (signedUrl: string, blob: Blob) =>
    fetch(signedUrl, {
      method: "PUT",
      // A year: the photo's address carries ?v=<version>, so a new photo is a new address.
      headers: { "content-type": blob.type, "x-upsert": "true", "cache-control": `max-age=${AVATAR_MAX_AGE}` },
      body: blob,
    });

  const upload = (file: File, crop: CropRect) =>
    start(async () => {
      const fresh = cropping?.fresh ?? true;
      setCropping(null);
      try {
        // Both encodes, the signed URLs and both uploads run at the same time. The full photo is best
        // effort: without it, a later "Edit photo" just starts from the cropped photo.
        const [blob, original, urls] = await Promise.all([
          toAvatarWebp(file, crop),
          fresh ? toOriginalWebp(file).catch(() => null) : null,
          avatarUploadUrls(fresh),
        ]);
        if (!urls.ok) return void toast.error(errorText(t, urls.error));
        const [res] = await Promise.all([
          put(urls.data.avatar, blob),
          original && urls.data.original ? put(urls.data.original, original).catch(() => null) : null,
        ]);
        if (!res.ok) return void toast.error(t.common.error);
        const c = await avatarCommit();
        if (!c.ok) return void toast.error(errorText(t, c.error));
        toast.success(t.settings.photoUpdated);
      } catch {
        toast.error(t.common.error);
      }
    });

  const remove = () =>
    start(async () => {
      const r = await avatarRemove();
      if (!r.ok) return void toast.error(errorText(t, r.error));
      toast.success(t.settings.photoRemoved);
    });

  const togglePush = (on: boolean) =>
    start(async () => {
      if (on) {
        const sub = await subscribePush();
        if (!sub) {
          setSupport(pushSupport());
          return;
        }
        const r = await savePushSubscription(sub);
        if (!r.ok) return void toast.error(t.common.error);
        setPushOn(true);
      } else {
        const endpoint = await unsubscribePush();
        if (endpoint) await deletePushSubscription(endpoint);
        setPushOn(false);
      }
    });

  /** Applies at once on this device; saved so it follows the player to their other devices. */
  const pickTextSize = (size: TextSize) => {
    if (size === textSize) return;
    const before = textSize;
    setSize(size);
    applyTextSize(size);
    start(async () => {
      const r = await setTextSize(size);
      if (!r.ok) {
        setSize(before);
        applyTextSize(before);
        toast.error(t.common.error);
      }
    });
  };

  const toggleEmail = (on: boolean) =>
    start(async () => {
      setEmailOn(on);
      const r = await setEmailNotifications(on);
      if (!r.ok) {
        setEmailOn(!on);
        toast.error(t.common.error);
      }
    });

  const toggleAdminEmails = (kind: "admin" | "matches", on: boolean) =>
    start(async () => {
      const set = kind === "matches" ? setAdminMatchesOn : setAdminOn;
      set(on);
      const r = await setAdminEmails(kind, on);
      if (!r.ok) {
        set(!on);
        toast.error(t.common.error);
      }
    });

  const doSignOut = () =>
    start(async () => {
      const endpoint = await unsubscribePush().catch(() => null);
      await signOut(endpoint);
    });

  const nameFields = [
    <div key="en" className="space-y-1.5">
      <Label htmlFor="s-name-en">{t.settings.nameEn}</Label>
      <Input
        id="s-name-en"
        dir="ltr"
        value={nameEn}
        maxLength={60}
        onChange={(e) => setNameEn(e.target.value)}
      />
    </div>,
    <div key="he" className="space-y-1.5">
      <Label htmlFor="s-name-he">{t.settings.nameHe}</Label>
      <Input
        id="s-name-he"
        dir="rtl"
        value={nameHe}
        maxLength={60}
        onChange={(e) => setNameHe(e.target.value)}
      />
    </div>,
  ];

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button variant="outline" size="sm">
          <Settings className="size-4" aria-hidden />
          {t.settings.title}
        </Button>
      </SheetTrigger>
      <SheetContent
        side="bottom"
        className="max-h-[92dvh] overflow-y-auto rounded-t-2xl"
      >
        <SheetHeader>
          <SheetTitle>{t.settings.title}</SheetTitle>
        </SheetHeader>
        <div className="space-y-5 px-4 pb-8">
          <section className="flex items-center gap-4">
            <PlayerAvatar
              id={me.id}
              name={name(me)}
              url={me.avatarUrl}
              size={64}
            />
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
              <Button
                size="sm"
                variant="outline"
                disabled={pending}
                onClick={() => fileRef.current?.click()}
              >
                {t.settings.changePhoto}
              </Button>
              {me.avatarUrl && (
                <Button size="sm" variant="outline" disabled={pending} onClick={editPhoto}>
                  {t.settings.editPhoto}
                </Button>
              )}
              {me.avatarUrl && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={remove}
                  className="text-destructive"
                >
                  {t.settings.removePhoto}
                </Button>
              )}
            </div>
            {cropping && <AvatarCropDialog file={cropping.file} onCancel={() => setCropping(null)} onCrop={upload} />}
          </section>

          <Separator />

          <section className="space-y-2">
            <div>
              <p className="font-medium">{t.settings.textSize}</p>
              <p className="text-xs text-muted-foreground">{t.settings.textSizeHint}</p>
            </div>
            <div role="radiogroup" aria-label={t.settings.textSize} className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1">
              {TEXT_SIZES.map((size) => (
                <button
                  key={size}
                  type="button"
                  role="radio"
                  aria-checked={textSize === size}
                  onClick={() => pickTextSize(size)}
                  className={cn(
                    "flex flex-col items-center rounded-md py-1.5 transition-colors",
                    textSize === size ? "bg-card font-medium text-foreground shadow-sm" : "text-muted-foreground hover:bg-card/60",
                  )}
                >
                  <span aria-hidden className={["text-base", "text-xl", "text-2xl"][size] + " leading-8"}>
                    Aa
                  </span>
                  <span className="text-xs">{[t.settings.textNormal, t.settings.textLarge, t.settings.textXLarge][size]}</span>
                </button>
              ))}
            </div>
          </section>

          <Separator />

          <section className="space-y-3">
            {locale === "he" ? [...nameFields].reverse() : nameFields}
            <div className="space-y-1.5">
              <Label htmlFor="s-phone">{t.settings.phone}</Label>
              <PhoneInput id="s-phone" value={phone} onChange={setPhone} required />
              <p className="text-xs text-muted-foreground">
                {t.settings.phoneHint}
              </p>
            </div>
            <Button className="w-full" disabled={pending} onClick={save}>
              {t.common.save}
            </Button>
          </section>

          <Separator />

          <section className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div>
                <p className="font-medium">{t.settings.push}</p>
                <p className="text-xs text-muted-foreground">
                  {t.settings.pushHint}
                </p>
              </div>
              <Switch
                checked={pushOn}
                disabled={pending || support !== "supported"}
                onCheckedChange={togglePush}
                aria-label={t.settings.push}
              />
            </div>
            {support === "ios-needs-install" && (
              <p className="text-xs text-muted-foreground">
                {t.settings.pushIosHint}
              </p>
            )}
            {support === "unsupported" && (
              <p className="text-xs text-muted-foreground">
                {t.settings.pushUnsupported}
              </p>
            )}
            {support === "denied" && (
              <p className="text-xs text-muted-foreground">
                {t.settings.pushDenied}
              </p>
            )}
          </section>

          {me.email && (
            <>
              <Separator />
              <section className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{t.settings.emailNotif}</p>
                  <p className="text-xs text-muted-foreground [overflow-wrap:anywhere]">
                    {t.settings.emailNotifHint(me.email)}
                  </p>
                </div>
                <Switch
                  checked={emailOn}
                  disabled={pending}
                  onCheckedChange={toggleEmail}
                  aria-label={t.settings.emailNotif}
                />
              </section>
            </>
          )}

          {me.email && me.admin && (
            <>
              <Separator />
              <section className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{t.settings.adminEmails}</p>
                  <p className="text-xs text-muted-foreground">
                    {t.settings.adminEmailsHint}
                  </p>
                </div>
                <Switch
                  checked={adminOn}
                  disabled={pending}
                  onCheckedChange={(on) => toggleAdminEmails("admin", on)}
                  aria-label={t.settings.adminEmails}
                />
              </section>
              <section className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-medium">{t.settings.adminMatchEmails}</p>
                  <p className="text-xs text-muted-foreground">
                    {t.settings.adminMatchEmailsHint}
                  </p>
                </div>
                <Switch
                  checked={adminMatchesOn}
                  disabled={pending}
                  onCheckedChange={(on) => toggleAdminEmails("matches", on)}
                  aria-label={t.settings.adminMatchEmails}
                />
              </section>
            </>
          )}

          <Separator />

          <section className="flex items-center justify-between">
            <span className="font-medium">{t.settings.language}</span>
            <LangToggle className="border" />
          </section>

          <Button
            variant="outline"
            className="w-full text-destructive"
            disabled={pending}
            onClick={doSignOut}
          >
            {t.settings.signOut}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
