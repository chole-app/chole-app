"use client";

import { Settings } from "lucide-react";
import { useEffect, useLayoutEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { LangToggle } from "@/components/lang-toggle";
import { applyTextSize, TEXT_SIZES, type TextSize } from "@/lib/text-size";
import { AvatarEditor } from "@/components/avatar-editor";
import { FollowButton } from "@/components/follow-button";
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
  isNextControlFlowError,
  reloadIfStaleAction,
  runAction,
} from "@/lib/action-client";
import { errorText } from "@/lib/error-text";
import {
  currentSubscription,
  pushSupport,
  type PushSupport,
  subscribePush,
  unsubscribePush,
} from "@/lib/push-client";
import { signOut } from "@/server/actions/auth";
import {
  avatarRemove,
  deletePushSubscription,
  savePushSubscription,
  setAdminEmails,
  setClubNightReminders,
  setEmailNotifications,
  setTextSize,
  updateMyProfile,
} from "@/server/actions/profile";

export interface FollowedPlayer {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  avatarUrl: string | null;
}

export interface MyProfile {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  phone: string | null;
  avatarUrl: string | null;
  /** The full photo the avatar was cropped from, if kept (to change the crop). */
  email: string | null;
  emailNotifications: boolean;
  /** The Monday CholeX night reminder. */
  clubNightReminders: boolean;
  /** Players they follow (private to them). */
  following: FollowedPlayer[];
  textSize: TextSize;
  /** Admins only (null for players): emails about sign-ups and first logins, and about logged matches. */
  admin: { alerts: boolean; matches: boolean } | null;
}

/** Remounts each time the sheet opens. Until then an unfollowed player stays listed, so a slip can be undone. */
function FollowedPlayers({ following }: { following: FollowedPlayer[] }) {
  const { t, name } = useT();
  const [listed] = useState(following);
  const now = new Set(following.map((p) => p.id));
  return (
    <section className="space-y-3">
      <div>
        <p className="font-medium">{t.follow.title}</p>
        <p className="text-xs text-muted-foreground">{listed.length ? t.follow.hint : t.follow.none}</p>
      </div>
      {listed.length > 0 && (
        <ul className="divide-y rounded-xl border bg-card px-3">
          {listed.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2">
              <PlayerAvatar id={p.id} name={name(p)} url={p.avatarUrl} size={36} />
              <span className="min-w-0 flex-1 truncate">{name(p)}</span>
              <FollowButton playerId={p.id} name={name(p)} following={now.has(p.id)} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function SettingsSheet({ me }: { me: MyProfile }) {
  const { t, locale, name } = useT();
  const [open, setOpen] = useState(false);
  const [nameEn, setNameEn] = useState(me.displayName);
  const [nameHe, setNameHe] = useState(me.displayNameHe ?? "");
  const [phone, setPhone] = useState(phoneForInput(me.phone));
  const [pending, start] = useTransition();

  const [support, setSupport] = useState<PushSupport | null>(null);
  const [pushOn, setPushOn] = useState(false);
  const [emailOn, setEmailOn] = useState(me.emailNotifications);
  const [clubNightOn, setClubNightOn] = useState(me.clubNightReminders);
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
      const r = await runAction(() =>
        updateMyProfile({
          displayName: nameEn,
          displayNameHe: nameHe,
          phone,
        }),
      );
      if (!r) return;
      if (!r.ok) return void toast.error(errorText(t, r.error));
      toast.success(t.settings.saved);
    });

  useLayoutEffect(() => () => setOpen(false), []);

  const remove = () =>
    start(async () => {
      const r = await runAction(() => avatarRemove());
      if (!r) return;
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
        const r = await runAction(() => savePushSubscription(sub));
        if (!r) return;
        if (!r.ok) return void toast.error(errorText(t, r.error));
        setPushOn(true);
      } else {
        const endpoint = await unsubscribePush();
        if (endpoint) {
          const r = await runAction(() => deletePushSubscription(endpoint));
          if (!r) return;
        }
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
      const r = await runAction(() => setTextSize(size));
      if (!r) return;
      if (!r.ok) {
        setSize(before);
        applyTextSize(before);
        toast.error(errorText(t, r.error));
      }
    });
  };

  const toggleEmail = (on: boolean) =>
    start(async () => {
      setEmailOn(on);
      const r = await runAction(() => setEmailNotifications(on));
      if (!r) return;
      if (!r.ok) {
        setEmailOn(!on);
        toast.error(errorText(t, r.error));
      }
    });

  const toggleClubNight = (on: boolean) =>
    start(async () => {
      setClubNightOn(on);
      const r = await runAction(() => setClubNightReminders(on));
      if (!r) return;
      if (!r.ok) {
        setClubNightOn(!on);
        toast.error(errorText(t, r.error));
      }
    });

  const toggleAdminEmails = (kind: "admin" | "matches", on: boolean) =>
    start(async () => {
      const set = kind === "matches" ? setAdminMatchesOn : setAdminOn;
      set(on);
      const r = await runAction(() => setAdminEmails(kind, on));
      if (!r) return;
      if (!r.ok) {
        set(!on);
        toast.error(errorText(t, r.error));
      }
    });

  const doSignOut = () =>
    start(async () => {
      const endpoint = await unsubscribePush().catch(() => null);
      try {
        await signOut(endpoint);
      } catch (err) {
        if (isNextControlFlowError(err)) throw err;
        if (reloadIfStaleAction(err)) return;
        console.error(err);
        toast.error(t.common.error);
      }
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
          <AvatarEditor
            id={me.id}
            name={name(me)}
            avatarUrl={me.avatarUrl}
            errorText={(code) => errorText(t, code)}
          >
            {me.avatarUrl && (
              <Button size="sm" variant="ghost" disabled={pending} onClick={remove} className="text-destructive">
                {t.settings.removePhoto}
              </Button>
            )}
          </AvatarEditor>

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

          <Separator />
          <section className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="font-medium">{t.settings.clubNight}</p>
              <p className="text-xs text-muted-foreground">
                {t.settings.clubNightHint}
              </p>
            </div>
            <Switch
              checked={clubNightOn}
              disabled={pending}
              onCheckedChange={toggleClubNight}
              aria-label={t.settings.clubNight}
            />
          </section>

          <Separator />

          <FollowedPlayers following={me.following} />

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
