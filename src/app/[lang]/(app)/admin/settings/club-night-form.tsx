"use client";

import Image from "next/image";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { runAction } from "@/lib/action-client";
import { isStartTime } from "@/lib/club-night";
import { errorText } from "@/lib/error-text";
import { formatDay } from "@/lib/i18n";
import { adminSetClubNight, adminSetClubNightDay } from "@/server/actions/admin";
import type { ActionResult } from "@/server/auth";

/** The Monday CholeX night reminder. Switches save at once; the page refreshes with the saved values. */
export function ClubNightForm({ enabled, startTime, days }: { enabled: boolean; startTime: string; days: { day: string; on: boolean }[] }) {
  const { t } = useT();
  const c = t.admin.clubNight;
  const [time, setTime] = useState(startTime);
  const [pending, start] = useTransition();
  const save = (action: () => Promise<ActionResult>) =>
    start(async () => {
      const r = await runAction(action);
      if (!r) return;
      if (!r.ok) return void toast.error(errorText(t, r.error));
      toast.success(t.admin.saved);
    });

  return (
    <div className="space-y-4">
      <div className="divide-y rounded-xl border bg-card">
        <section className="flex items-center justify-between gap-3 px-3 py-2.5">
          <div className="min-w-0 space-y-1">
            <h3 className="text-sm font-medium">{c.reminder}</h3>
            <p className="text-xs leading-snug text-muted-foreground">{c.reminderHint}</p>
          </div>
          <Switch
            checked={enabled}
            disabled={pending}
            onCheckedChange={(on) => save(() => adminSetClubNight({ enabled: on }))}
            aria-label={c.reminder}
          />
        </section>
        <form
          noValidate
          className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5 px-3 py-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            if (!isStartTime(time)) return void toast.error(c.invalidStartTime);
            save(() => adminSetClubNight({ startTime: time }));
          }}
        >
          <div className="min-w-0 space-y-1">
            <h3 className="text-sm font-medium">{c.startTime}</h3>
            <p className="text-xs leading-snug text-muted-foreground">{c.startTimeHint}</p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <Input
              type="time"
              dir="ltr"
              value={time}
              onChange={(e) => setTime(e.target.value)}
              aria-label={c.startTime}
              className="w-28 text-center tabular-nums"
            />
            <Button type="submit" disabled={pending || !time || time === startTime}>
              {t.common.save}
            </Button>
          </div>
        </form>
      </div>

      {enabled && (
        <>
          <div className="space-y-2">
            <div className="space-y-1">
              <h3 className="text-sm font-semibold text-muted-foreground">{c.upcoming}</h3>
              <p className="text-xs leading-snug text-muted-foreground">{c.upcomingHint}</p>
            </div>
            <div className="divide-y rounded-xl border bg-card">
              {days.map(({ day, on }) => (
                <section key={day} className="flex items-center justify-between gap-3 px-3 py-2.5">
                  <div>
                    <p className="text-sm font-medium">{formatDay(t, day)}</p>
                    <p className="text-xs text-muted-foreground">{on ? c.dayOn : c.dayOff}</p>
                  </div>
                  <Switch
                    checked={on}
                    disabled={pending}
                    onCheckedChange={(next) => save(() => adminSetClubNightDay(day, next))}
                    aria-label={formatDay(t, day)}
                  />
                </section>
              ))}
            </div>
          </div>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold text-muted-foreground">{c.preview}</h3>
            <div className="flex items-center gap-3 rounded-2xl border bg-card p-3">
              <Image src="/icon-192.png" alt="" width={40} height={40} className="rounded-lg" />
              <div className="min-w-0 text-sm">
                <p className="font-semibold">{t.push.clubNight}</p>
                <p>{t.push.clubNightBody(startTime)}</p>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
