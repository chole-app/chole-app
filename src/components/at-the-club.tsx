"use client";

import { MapPin } from "lucide-react";
import { useTransition } from "react";
import { toast } from "sonner";
import { setPresent, usePresent } from "@/components/active-now";
import { AppLink as Link } from "@/components/app-link";
import { useT } from "@/components/i18n-provider";
import { Num } from "@/components/num";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import { runAction } from "@/lib/action-client";
import type { PresentPlayer } from "@/lib/active-now";
import { clubTime } from "@/lib/dates";
import { errorText } from "@/lib/error-text";
import { cn } from "@/lib/utils";
import { setHere } from "@/server/actions/presence";

const BAR_PHOTOS = 3;
// With enlarged text (lib/text-size.ts) there is room for one photo: the bar must stay one line, so it
// doesn't push the ladder down.
const NORMAL_TEXT = "[.text-large_&]:hidden [.text-xlarge_&]:hidden";
const LARGE_TEXT = "hidden [.text-large_&]:inline [.text-xlarge_&]:inline";

/** The ladder's "Today at the club" bar, with the photos of who is there now. Opens Today. */
export function TodayBar({ matches, initial }: { matches: number; initial: PresentPlayer[] }) {
  const { t, name } = useT();
  const present = usePresent(initial);
  const n = present.length;
  const more = n - BAR_PHOTOS;
  const text = matches > 0 ? (n > 0 ? t.today.bannerShort(matches) : t.today.banner(matches)) : n > 0 ? t.here.title : t.here.barEmpty;
  return (
    <Link
      href="/today"
      className="flex items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-sm font-medium"
    >
      <span className="min-w-0 flex-1">{text}</span>
      {n > 0 && (
        // Taller than the text line, so pulled in: the bar keeps its height.
        <span className="-my-1 flex shrink-0 items-center gap-2" role="group" aria-label={t.here.count(n)}>
          {present.slice(0, BAR_PHOTOS).map((p, i) => (
            <PlayerAvatar key={p.id} id={p.id} name={name(p)} url={p.avatarUrl} size={22} className={i > 0 ? NORMAL_TEXT : undefined} />
          ))}
          {more > 0 && <Num className={cn("ps-0.5 text-xs text-muted-foreground", NORMAL_TEXT)}>+{more}</Num>}
          {n > 1 && <Num className={cn("ps-0.5 text-xs text-muted-foreground", LARGE_TEXT)}>+{n - 1}</Num>}
        </span>
      )}
      <span aria-hidden className="text-accent rtl:rotate-180">→</span>
    </Link>
  );
}

/** Today's "At the club now": everyone there, and the "I'm here" / "I left" button. */
export function AtTheClub({ meId, initial }: { meId: string; initial: PresentPlayer[] }) {
  const { t, name } = useT();
  const present = usePresent(initial);
  const [pending, start] = useTransition();
  const mine = present.find((p) => p.id === meId);
  const list = mine ? [mine, ...present.filter((p) => p !== mine)] : present;
  const toggle = () =>
    start(async () => {
      const r = await runAction(() => setHere(!mine));
      if (!r) return;
      if (r.ok) setPresent(r.data);
      else toast.error(errorText(t, r.error));
    });
  return (
    <section className="space-y-3 rounded-xl border bg-card px-3.5 py-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-semibold">{list.length > 0 ? t.here.count(list.length) : t.here.empty}</h2>
          {list.length === 0 && <p className="text-sm text-muted-foreground">{t.here.emptyHint}</p>}
        </div>
        <Button type="button" size="sm" variant={mine ? "outline" : "default"} className="shrink-0" disabled={pending} onClick={toggle}>
          {!mine && <MapPin className="size-4" aria-hidden />}
          {mine ? t.here.left : t.here.here}
        </Button>
      </div>
      {list.length > 0 && (
        <ul className="grid grid-cols-5 gap-x-1 gap-y-3 pt-1">
          {list.map((p) => (
            <li key={p.id} className="min-w-0">
              <Link href={`/players/${p.id}`} className="flex flex-col items-center gap-1.5 text-xs">
                <PlayerAvatar id={p.id} name={name(p)} url={p.avatarUrl} size={42} />
                <span className="max-w-full truncate">{p === mine ? t.here.you : name(p).split(" ")[0]}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {mine && <p className="border-t pt-2.5 text-xs text-muted-foreground">{t.here.until(clubTime(mine.until))}</p>}
    </section>
  );
}
