import { AppLink as Link } from "@/components/app-link";
import { clubTime } from "@/lib/dates";
import type { Dict, Locale } from "@/lib/i18n";
import { nameIn } from "@/lib/i18n";
import type { MatchDelta } from "@/lib/rating/replay";
import { cn } from "@/lib/utils";
import type { PublicMatch, PublicPlayer } from "@/server/queries";
import { Delta, Num } from "./num";
import { Countdown } from "./countdown";
import { PlayerAvatar } from "./player-avatar";
import { Badge } from "./ui/badge";
import { Score } from "@/components/score";

export function formatDate(d: string, locale: Locale) {
  const [y, m, day] = d.split("-").map(Number);
  return new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(y, m - 1, day)),
  ) + (y !== new Date().getUTCFullYear() ? ` ${y}` : "");
}

export function MatchDate({ playedOn, createdAt, locale }: { playedOn: string; createdAt: string; locale: Locale }) {
  return (
    <span>
      {formatDate(playedOn, locale)} <Num>{clubTime(createdAt)}</Num>
    </span>
  );
}

export function StatusBadge({ status, t }: { status: PublicMatch["status"]; t: Dict }) {
  if (status === "confirmed") return null;
  const cls = {
    pending: "bg-chart-4/30 text-foreground",
    disputed: "bg-destructive/15 text-destructive",
    voided: "bg-muted text-muted-foreground",
    cancelled: "bg-muted text-muted-foreground",
  }[status];
  return <Badge className={cn("border-0", cls)}>{t.matches[status]}</Badge>;
}

/** One match: winner on the start side, loser on the end side. */
export function MatchRow({
  m,
  byId,
  delta,
  projected,
  t,
  locale,
  extra,
  showGames,
}: {
  m: PublicMatch;
  byId: Record<string, PublicPlayer>;
  delta?: MatchDelta;
  /** Not counted yet: what confirming it would do (projectedDeltas), shown lighter. */
  projected?: MatchDelta;
  t: Dict;
  locale: Locale;
  extra?: React.ReactNode;
  showGames?: boolean;
}) {
  const aWon = m.setsA > m.setsB;
  const w = byId[aWon ? m.a : m.b];
  const l = byId[aWon ? m.b : m.a];
  const shown = delta ?? projected;
  const wd = shown ? (aWon ? shown.aAfter - shown.aBefore : shown.bAfter - shown.bBefore) : null;
  const ld = shown ? (aWon ? shown.bAfter - shown.bBefore : shown.aAfter - shown.aBefore) : null;
  const dCls = delta ? "text-xs" : "text-xs opacity-60";
  const games =
    showGames && m.games && m.games.length > 0
      ? m.games.map((g) => (aWon ? `${g.a}-${g.b}` : `${g.b}-${g.a}`)).join(", ")
      : null;
  if (!w || !l) return null;
  return (
    <Link href={`/matches/${m.id}`} className="block px-3 py-2.5 hover:bg-muted/50">
      <div className="flex items-center gap-2">
        <span className="flex min-w-0 flex-1 items-center gap-2">
          <PlayerAvatar id={w.id} name={nameIn(w, locale)} url={w.avatarUrl} size={28} />
          <span className="truncate text-sm font-semibold">{nameIn(w, locale)}</span>
          <Delta value={wd} className={dCls} />
        </span>
        <Score className="rounded-md bg-muted px-2 py-0.5 text-sm font-bold" winner={Math.max(m.setsA, m.setsB)} loser={Math.min(m.setsA, m.setsB)} />
        <span className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <Delta value={ld} className={dCls} />
          <span className="truncate text-sm text-muted-foreground">{nameIn(l, locale)}</span>
          <PlayerAvatar id={l.id} name={nameIn(l, locale)} url={l.avatarUrl} size={28} />
        </span>
      </div>
      {games && <Num className="mt-1 block text-xs text-muted-foreground">{games}</Num>}
      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
        <MatchDate playedOn={m.playedOn} createdAt={m.createdAt} locale={locale} />
        <StatusBadge status={m.status} t={t} />
        {m.status === "pending" && m.autoConfirmAt && !delta && <Countdown at={m.autoConfirmAt} className="text-xs" />}
        {!delta && projected && <span>· {t.matches.ifConfirmed}</span>}
        {extra}
      </div>
    </Link>
  );
}
