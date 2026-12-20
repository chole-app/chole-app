import { ChevronDown, Flame } from "lucide-react";
import { AppLink as Link } from "@/components/app-link";
import type { Dict, Locale } from "@/lib/i18n";
import { nameIn } from "@/lib/i18n";
import { isHotStreak } from "@/lib/rating/awards";
import type { ClubRules, LadderEntry } from "@/lib/rating/replay";
import type { PublicPlayer } from "@/server/queries";
import { Delta, Num } from "./num";
import { PlayerAvatar } from "./player-avatar";
import { UrlDetails } from "./url-details";

export function LadderList({
  ladder,
  byId,
  t,
  locale,
  meId,
  rules,
}: {
  ladder: LadderEntry[];
  /** Club settings, for the section hints. */
  rules: ClubRules;
  byId: Record<string, PublicPlayer>;
  t: Dict;
  locale: Locale;
  meId?: string | null;
}) {
  const section = (s: LadderEntry["section"]) => ladder.filter((e) => e.section === s);
  const rows = (entries: LadderEntry[], muted = false) => (
    <ol className="divide-y rounded-xl border bg-card">
      {entries.map((e) => (
        <Row key={e.id} e={e} p={byId[e.id]} locale={locale} muted={muted} me={e.id === meId} />
      ))}
    </ol>
  );
  const established = section("established");
  const provisional = section("provisional");
  const inactive = section("inactive");
  const unplayed = section("unplayed");

  if (ladder.length === 0) return <p className="text-muted-foreground">{t.ladder.empty}</p>;

  return (
    <div className="space-y-6">
      {established.length > 0 && rows(established)}
      {provisional.length > 0 && (
        <section className="space-y-2">
          <SectionTitle title={t.ladder.provisional} hint={t.ladder.provisionalHint(rules.provisionalMatches)} />
          {rows(provisional, true)}
        </section>
      )}
      {inactive.length > 0 && (
        <UrlDetails param="inactive" className="group space-y-2">
          <summary className="flex cursor-pointer list-none items-center gap-2">
            <SectionTitle title={`${t.ladder.inactive} (${inactive.length})`} hint={t.ladder.inactiveHint(rules.inactiveAfterDays)} />
            <ChevronDown className="size-4 text-muted-foreground transition group-open:rotate-180" />
          </summary>
          <div className="pt-2">{rows(inactive, true)}</div>
        </UrlDetails>
      )}
      {unplayed.length > 0 && (
        <UrlDetails param="unplayed" className="group space-y-2">
          <summary className="flex cursor-pointer list-none items-center gap-2">
            <SectionTitle title={`${t.ladder.unplayed} (${unplayed.length})`} />
            <ChevronDown className="size-4 text-muted-foreground transition group-open:rotate-180" />
          </summary>
          <div className="pt-2">{rows(unplayed, true)}</div>
        </UrlDetails>
      )}
    </div>
  );
}

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <h2 className="text-sm font-semibold text-muted-foreground">
      {title}
      {hint && <span className="ms-2 font-normal text-xs">· {hint}</span>}
    </h2>
  );
}

function Row({ e, p, locale, muted, me }: { e: LadderEntry; p: PublicPlayer; locale: Locale; muted: boolean; me: boolean }) {
  const name = nameIn(p, locale);
  return (
    <li>
      <Link
        href={`/players/${e.id}`}
        className={`flex items-center gap-3 px-3 py-2.5 hover:bg-muted/50 ${me ? "bg-accent/10" : ""}`}
      >
        <span className="w-6 text-center text-sm font-semibold text-muted-foreground">
          {e.rank !== null ? <Num>{e.rank}</Num> : "·"}
        </span>
        <PlayerAvatar id={e.id} name={name} url={p.avatarUrl} size={36} />
        <span className="min-w-0 flex-1 truncate font-medium">
          {name}
          {isHotStreak(e.streak) && <Flame className="ms-1 inline size-4 text-accent" aria-label="hot streak" />}
        </span>
        <span className="flex flex-col items-end leading-tight">
          <Num className={`text-base font-semibold ${muted ? "text-muted-foreground" : ""}`}>
            {e.rated ? Math.round(e.rating) : "—"}
          </Num>
          <Delta value={e.lastDelta} className="text-xs" />
        </span>
      </Link>
    </li>
  );
}
