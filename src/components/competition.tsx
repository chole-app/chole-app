import { CupSoda, IdCard, Shirt } from "lucide-react";
import { type CompetitionRules, type DrawNo, drawPlaces, type Prize } from "@/lib/competition";
import type { Dict } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { Num } from "./num";

const ICONS = { membership: IdCard, shirt: Shirt, drinks: CupSoda, replacement: CupSoda };
export const DRAW_PRIZE: Record<DrawNo, Prize> = { 1: "membership", 2: "shirt", 3: "drinks" };

export function prizeText(t: Dict, prize: Prize, rules: CompetitionRules): string {
  const p = t.competition.prize;
  if (prize === "membership") return p.membership(rules.membership_discount_pct);
  if (prize === "shirt") return p.shirt;
  return p.drinks(prize === "drinks" ? rules.drinks_ils : rules.replacement_ils);
}

/** "2027-02" → "February 2027" */
export function monthName(t: Dict, month: string): string {
  const [y, m] = month.split("-").map(Number);
  return t.competition.monthYear(t.months[m - 1], y);
}

export function PlacesRange({ rules, draw, t }: { rules: CompetitionRules; draw: DrawNo; t: Dict }) {
  const [from, to] = drawPlaces(rules, draw);
  if (to === null) return <>{t.competition.placesFrom(from)}</>;
  if (from === to) return <>{t.competition.placeN(from)}</>;
  return (
    <>
      {t.competition.places} <Num>{`${from}–${to}`}</Num>
    </>
  );
}

/** A draw's prize with its icon; the first draw stands out. */
export function DrawHeading({
  draw,
  rules,
  t,
  as: Title = "h2",
}: {
  draw: DrawNo;
  rules: CompetitionRules;
  t: Dict;
  as?: "h2" | "span";
}) {
  const Icon = ICONS[DRAW_PRIZE[draw]];
  return (
    <div className="flex items-center gap-2.5">
      <span
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-lg",
          draw === 1 ? "bg-accent text-primary" : "bg-secondary",
        )}
      >
        <Icon className="size-5" aria-hidden />
      </span>
      <div className="min-w-0">
        <Title className="block leading-tight font-semibold">{prizeText(t, DRAW_PRIZE[draw], rules)}</Title>
        <span className="text-xs text-muted-foreground">
          {t.competition.draw(draw)} · <PlacesRange rules={rules} draw={draw} t={t} />
        </span>
      </div>
    </div>
  );
}
