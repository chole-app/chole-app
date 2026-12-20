import { Rocket, Swords, TrendingUp } from "lucide-react";
import { AppLink as Link } from "@/components/app-link";
import type { Dict, Locale } from "@/lib/i18n";
import { nameIn } from "@/lib/i18n";
import type { Award, MonthHighlights } from "@/lib/rating/awards";
import type { PublicPlayer } from "@/server/queries";
import { Num } from "./num";
import { PlayerAvatar } from "./player-avatar";

const ICONS = { mostImproved: TrendingUp, mostActive: Rocket, giantKiller: Swords };

export function HighlightsStrip({
  hl,
  byId,
  t,
  locale,
  hideEmpty = false,
  dark = false,
}: {
  hl: MonthHighlights;
  byId: Record<string, PublicPlayer>;
  t: Dict;
  locale: Locale;
  hideEmpty?: boolean;
  dark?: boolean;
}) {
  const cards = (["mostImproved", "mostActive", "giantKiller"] as const).filter((k) => !hideEmpty || hl[k]);
  if (cards.length === 0) return null;
  return (
    <div className="grid grid-cols-3 gap-2">
      {cards.map((k) => (
        <Card key={k} kind={k} award={hl[k]} byId={byId} t={t} locale={locale} dark={dark} />
      ))}
    </div>
  );
}

function Card({
  kind,
  award,
  byId,
  t,
  locale,
  dark,
}: {
  kind: keyof typeof ICONS;
  award: Award | null;
  byId: Record<string, PublicPlayer>;
  t: Dict;
  locale: Locale;
  dark: boolean;
}) {
  const Icon = ICONS[kind];
  const p = award ? byId[award.playerId] : null;
  const body = (
    <div className={`flex h-full flex-col items-center gap-1 rounded-xl border p-2 text-center ${dark ? "bg-card" : "bg-card"}`}>
      <span className="flex items-center gap-1 text-[0.6875rem] font-medium text-accent">
        <Icon className="size-3.5" aria-hidden />
        {t.highlights[kind]}
      </span>
      {p && award ? (
        <>
          <PlayerAvatar id={p.id} name={nameIn(p, locale)} url={p.avatarUrl} size={36} />
          <span className="line-clamp-1 text-xs font-medium">{nameIn(p, locale)}</span>
          <span className="text-[0.6875rem] text-muted-foreground">
            {kind === "mostImproved" && <Num className="text-win">+{Math.round(award.value)}</Num>}
            {kind === "mostActive" && t.highlights.matches(award.value)}
            {kind === "giantKiller" && <Num>+{Math.round(award.value)}</Num>}
          </span>
        </>
      ) : (
        <span className="my-auto text-xs text-muted-foreground">{t.highlights.inProgress}</span>
      )}
    </div>
  );
  if (!p) return body;
  return (
    <Link href={kind === "giantKiller" && award?.matchId ? `/matches/${award.matchId}` : `/players/${p.id}`}>{body}</Link>
  );
}
