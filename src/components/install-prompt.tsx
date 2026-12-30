"use client";

import { Bell, Download, Share, X } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { reloadIfStaleAction } from "@/lib/action-client";
import { errorText } from "@/lib/error-text";
import { currentSubscription, pushSupport, subscribePush } from "@/lib/push-client";
import { savePushSubscription } from "@/server/actions/profile";
import { useT } from "./i18n-provider";

const SNOOZE_KEY = "install-prompt-snoozed-until";
const SNOOZE_DAYS = 14;
const SHOW_DELAY_MS = 2500;

type InstallEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

// Chrome/Android fire this once, possibly before React hydrates: catch it at module load.
let deferred: InstallEvent | null = null;
const installListeners = new Set<() => void>();
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallEvent;
    installListeners.forEach((l) => l());
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
    installListeners.forEach((l) => l());
  });
}

function isStandalone() {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (navigator as { standalone?: boolean }).standalone === true
  );
}

const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

type State = {
  install: "done" | "prompt" | "ios" | "none";
  push: "done" | "ask" | "after-install" | "none";
};

async function computeState(signedIn: boolean): Promise<State> {
  const standalone = isStandalone();
  const install: State["install"] = standalone ? "done" : deferred ? "prompt" : isIos() ? "ios" : "none";
  let push: State["push"] = "none";
  if (signedIn) {
    const s = pushSupport();
    if (s === "ios-needs-install") push = "after-install";
    else if (s === "supported") {
      if (Notification.permission === "granted" && (await currentSubscription())) push = "done";
      else push = "ask";
    }
  }
  return { install, push };
}

const HIDDEN_ON = /^\/(login|welcome|hello)(\/|$)/;

/**
 * A floating card above the bottom nav suggesting the two things that make the app
 * work best on a phone: installing it to the Home Screen, and turning on push.
 * Shows only what's still missing; "Not now" snoozes it for two weeks.
 */
export function InstallPrompt({ signedIn }: { signedIn: boolean }) {
  const { t } = useT();
  const path = usePathname().replace(/^\/(he|en)(?=\/|$)/, "") || "/";
  const [state, setState] = useState<State | null>(null);
  const [visible, setVisible] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    let alive = true;
    const refresh = () =>
      void computeState(signedIn).then((s) => {
        if (alive) setState(s);
      });
    const timer = setTimeout(() => {
      if (Number(localStorage.getItem(SNOOZE_KEY) ?? 0) > Date.now()) return;
      refresh();
      setVisible(true);
    }, SHOW_DELAY_MS);
    installListeners.add(refresh);
    return () => {
      alive = false;
      clearTimeout(timer);
      installListeners.delete(refresh);
    };
  }, [signedIn]);

  if (!visible || !state || HIDDEN_ON.test(path)) return null;
  const showInstall = state.install === "prompt" || state.install === "ios";
  const showPush = state.push === "ask" || state.push === "after-install";
  if (!showInstall && !showPush) return null;

  const snooze = () => {
    localStorage.setItem(SNOOZE_KEY, String(Date.now() + SNOOZE_DAYS * 86_400_000));
    setVisible(false);
  };

  const install = () =>
    start(async () => {
      if (!deferred) return;
      await deferred.prompt();
      const { outcome } = await deferred.userChoice;
      deferred = null;
      if (outcome === "accepted") setState((s) => s && { ...s, install: "done" });
      else setState((s) => s && { ...s, install: "none" });
    });

  const enablePush = () =>
    start(async () => {
      try {
        const sub = await subscribePush();
        if (!sub) {
          if (Notification.permission === "denied") toast.error(t.settings.pushDenied);
          setState((s) => s && { ...s, push: "none" });
          return;
        }
        const r = await savePushSubscription(sub);
        if (!r.ok) return void toast.error(errorText(t, r.error));
        toast.success(t.install.pushOn);
        setState((s) => s && { ...s, push: "done" });
      } catch (e) {
        if (reloadIfStaleAction(e)) return;
        console.error("push subscribe failed", e);
        toast.error(t.common.error);
      }
    });

  return (
    <div
      role="dialog"
      aria-labelledby="install-prompt-title"
      className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-50 px-3 animate-in fade-in slide-in-from-bottom-4 duration-300"
    >
      <div className="relative mx-auto max-w-lg rounded-2xl border bg-card p-4 shadow-xl">
        <button
          type="button"
          onClick={snooze}
          aria-label={t.install.dismiss}
          className="absolute top-2.5 end-2.5 rounded-full p-1 text-muted-foreground hover:bg-muted"
        >
          <X className="size-4" />
        </button>
        <div className="flex items-center gap-3 pe-6">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/icon-192.png" alt="" className="size-11 shrink-0 rounded-xl" />
          <div>
            <p id="install-prompt-title" className="font-semibold leading-tight">
              {t.install.title}
            </p>
            <p className="text-sm text-muted-foreground">{t.install.subtitle}</p>
          </div>
        </div>

        <div className="mt-3 space-y-2">
          {state.install === "prompt" && (
            <Row icon={<Download className="size-4" />} text={t.install.installText}>
              <Button size="sm" onClick={install} disabled={pending}>
                {t.install.installButton}
              </Button>
            </Row>
          )}
          {state.install === "ios" && (
            <Row icon={<Share className="size-4" />} text={t.install.ios} />
          )}
          {state.push === "ask" && (
            <Row icon={<Bell className="size-4" />} text={t.install.pushText}>
              <Button size="sm" onClick={enablePush} disabled={pending}>
                {t.install.pushButton}
              </Button>
            </Row>
          )}
          {state.push === "after-install" && (
            <Row icon={<Bell className="size-4" />} text={t.install.pushAfterInstall} />
          )}
        </div>

        <div className="mt-2 flex justify-end">
          <Button variant="ghost" size="sm" onClick={snooze} className="text-muted-foreground">
            {t.install.notNow}
          </Button>
        </div>
      </div>
    </div>
  );
}

function Row({ icon, text, children }: { icon: React.ReactNode; text: string; children?: React.ReactNode }) {
  return (
    <div className="flex items-center gap-3 rounded-xl bg-muted/60 p-2.5 text-sm">
      <span className="shrink-0 text-accent">{icon}</span>
      <span className="flex-1">{text}</span>
      {children}
    </div>
  );
}
