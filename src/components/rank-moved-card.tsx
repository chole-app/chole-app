"use client";

import { X } from "lucide-react";
import { AppLink as Link } from "@/components/app-link";
import { useEffect, useRef, useState } from "react";
import { type RankChange, type RankSnapshot, type RankViewSession, nextRankView } from "@/lib/rank-moved";
import { useT } from "./i18n-provider";
import { Delta, Num } from "./num";

const key = (me: string) => `chole:rank-seen:${me}`;

function read(me: string): RankSnapshot | null {
  try {
    const raw = localStorage.getItem(key(me));
    return raw ? (JSON.parse(raw) as RankSnapshot) : null;
  } catch {
    return null;
  }
}

export function RankMovedCard({
  me,
  now,
  names,
}: {
  me: string;
  now: RankSnapshot;
  names: Record<string, { displayName: string; displayNameHe: string | null }>;
}) {
  const { t, locale, name } = useT();
  const [change, setChange] = useState<RankChange | null>(null);
  const sessionRef = useRef<RankViewSession | null>(null);

  useEffect(() => {
    const { change: c, session } = nextRankView(me, sessionRef.current, read(me), now);
    // Shown once: remember what was seen right away, so the next page doesn't show it again.
    try {
      localStorage.setItem(key(me), JSON.stringify(now));
    } catch {}
    sessionRef.current = session;
    // localStorage exists only in the browser, so the card can only be decided after hydration.
    setChange(c);
  }, [me, now]);

  if (!change) return null;
  const list = new Intl.ListFormat(locale === "he" ? "he" : "en", { type: "conjunction" });
  const shown = change.passed.slice(0, 3).map((id) => name(names[id]));
  if (change.passed.length > 3) shown.push(t.moved.others(change.passed.length - 3));

  return (
    <div className="relative rounded-xl border border-accent/40 bg-accent/10 p-3 pe-10">
      <button
        type="button"
        onClick={() => {
          sessionRef.current = { me, base: now, lastSeenRated: now.rated };
          setChange(null);
        }}
        aria-label={t.common.close}
        className="absolute end-2 top-2 rounded-full p-1 text-muted-foreground hover:bg-accent/20"
      >
        <X className="size-4" />
      </button>
      <p className="text-xs text-muted-foreground">{t.moved.title(change.matches)}</p>
      <Link href={`/players/${me}`} className="mt-1 flex flex-wrap items-baseline gap-x-3">
        <Delta value={change.delta} className="text-2xl font-bold" />
        <span className="text-sm text-muted-foreground">
          {t.moved.rating} <Num>{Math.round(now.rating)}</Num>
        </span>
        {change.rank !== null && (
          <span className="font-semibold">
            {change.newlyRanked ? t.moved.newlyRanked(change.rank) : t.moved.nowRank(change.rank)}
          </span>
        )}
      </Link>
      {shown.length > 0 && <p className="mt-1 text-sm">{t.moved.passed(list.format(shown))}</p>}
      {change.toRanked > 0 && <p className="mt-1 text-sm text-muted-foreground">{t.moved.toRanked(change.toRanked)}</p>}
    </div>
  );
}
