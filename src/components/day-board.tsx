import { Rocket, Swords, TrendingUp } from "lucide-react";
import { AppLink as Link } from "@/components/app-link";
import type { Dict, Locale } from "@/lib/i18n";
import { nameIn } from "@/lib/i18n";
import type { DaySummary } from "@/lib/rating/day";
import { cn } from "@/lib/utils";
import type { PublicPlayer } from "@/server/queries";
import { Delta, Num } from "./num";
import { PlayerAvatar } from "./player-avatar";
import { WinLoss } from "@/components/score";

// The day's table and awards, shared by /today (phone) and /tv/today (club TV, `tv` sizes).

export function DayAwards({
  s,
  byId,
  t,
  locale,
  tv = false,
}: {
  s: DaySummary;
  byId: Record<string, PublicPlayer>;
  t: Dict;
  locale: Locale;
  tv?: boolean;
}) {
  const cards = [
    s.biggestGain && {
      key: "gain",
      Icon: TrendingUp,
      label: t.today.biggestGain,
      player: byId[s.biggestGain.playerId],
      value: <Delta value={s.biggestGain.value} />,
      href: `/players/${s.biggestGain.playerId}`,
    },
    s.upset && {
      key: "upset",
      Icon: Swords,
      label: t.today.upset,
      player: byId[s.upset.winnerId],
      value: (
        <span className="text-muted-foreground">
          {/* isolate the name: an English name inside Hebrew text keeps the word order */}
          {t.today.upsetBody(`\u2068${nameIn(byId[s.upset.loserId], locale)}\u2069`, Math.round(s.upset.gap))}
        </span>
      ),
      href: `/matches/${s.upset.matchId}`,
    },
    s.mostMatches && {
      key: "most",
      Icon: Rocket,
      label: t.today.mostMatches,
      player: byId[s.mostMatches.playerId],
      value: <span className="text-muted-foreground">{t.highlights.matches(s.mostMatches.value)}</span>,
      href: `/players/${s.mostMatches.playerId}`,
    },
  ].filter((c) => c && c.player) as {
    key: string;
    Icon: typeof Rocket;
    label: string;
    player: PublicPlayer;
    value: React.ReactNode;
    href: string;
  }[];
  if (cards.length === 0) return null;
  return (
    <div className={cn("grid gap-2", tv ? "grid-cols-3 gap-3" : "grid-cols-3")}>
      {cards.map(({ key, Icon, label, player, value, href }) => (
        <Link key={key} href={href} className={cn("flex flex-col items-center gap-1 rounded-xl border bg-card text-center", tv ? "p-4" : "p-2")}>
          <span className={cn("flex items-center gap-1 font-medium text-accent", tv ? "text-base" : "text-[0.6875rem]")}>
            <Icon className={tv ? "size-5" : "size-3.5"} aria-hidden />
            {label}
          </span>
          <PlayerAvatar id={player.id} name={nameIn(player, locale)} url={player.avatarUrl} size={tv ? 72 : 36} />
          <span className={cn("line-clamp-1 font-medium", tv ? "text-xl" : "text-xs")}>{nameIn(player, locale)}</span>
          <span className={tv ? "text-lg" : "text-[0.6875rem]"}>{value}</span>
        </Link>
      ))}
    </div>
  );
}

export function DayTable({
  s,
  byId,
  t,
  locale,
  meId,
  tv = false,
}: {
  s: DaySummary;
  byId: Record<string, PublicPlayer>;
  t: Dict;
  locale: Locale;
  meId?: string | null;
  tv?: boolean;
}) {
  return (
    <ol className={cn("overflow-hidden rounded-xl border bg-card", tv ? "divide-y divide-border" : "divide-y")}>
      <li className={cn("flex items-center gap-3 text-muted-foreground", tv ? "px-5 py-2 text-base" : "px-3 py-1.5 text-xs")}>
        <span className={tv ? "w-8" : "w-5"} />
        <span className="flex-1">{t.today.player}</span>
        <span className={cn("text-center", tv ? "w-24" : "w-12")}>{t.today.record}</span>
        <span className={cn("text-end", tv ? "w-28" : "w-14")}>{t.today.rating}</span>
      </li>
      {s.rows.map((r, i) => {
        const p = byId[r.playerId];
        if (!p) return null;
        return (
          <li key={r.playerId} className={cn(r.playerId === meId && "bg-accent/10")}>
            <Link href={`/players/${p.id}`} className={cn("flex items-center gap-3", tv ? "px-5 py-3" : "px-3 py-2")}>
              <span className={cn("text-center font-bold text-muted-foreground", tv ? "w-8 text-2xl" : "w-5 text-sm")}>
                <Num>{i + 1}</Num>
              </span>
              <PlayerAvatar id={p.id} name={nameIn(p, locale)} url={p.avatarUrl} size={tv ? 48 : 32} />
              <span className={cn("min-w-0 flex-1 truncate font-medium", tv ? "text-2xl" : "text-sm")}>{nameIn(p, locale)}</span>
              <WinLoss wins={r.wins} losses={r.losses} className={cn("justify-center font-semibold", tv ? "w-24 text-2xl" : "w-12 text-sm")} />
              <span className={cn("flex flex-col items-end leading-tight", tv ? "w-28" : "w-14")}>
                {r.delta !== null ? (
                  <Delta value={r.delta} className={cn("font-semibold", tv ? "text-2xl" : "text-sm")} />
                ) : (
                  <span className={cn("text-muted-foreground", tv ? "text-base" : "text-xs")}>{t.matches.pending}</span>
                )}
                {r.delta !== null && r.pending > 0 && (
                  <span className={cn("text-muted-foreground", tv ? "text-sm" : "text-[0.625rem]")}>{t.today.morePending(r.pending)}</span>
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ol>
  );
}
