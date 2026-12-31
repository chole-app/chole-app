import { Num } from "@/components/num";
import type { NextMatchPoints as Next } from "@/lib/competition";
import type { Dict } from "@/lib/i18n";

/** On another player's profile: the prize points my next match against them would give, and what for. */
export function NextMatchPoints({ t, next, weekBonus }: { t: Dict; next: Next; weekBonus: number }) {
  const n = t.competition.next;
  return (
    <section className="space-y-2.5 rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">{n.profileTitle}</h2>
          <p className="text-sm text-muted-foreground">{n.profileHint}</p>
        </div>
        <p className="flex shrink-0 items-baseline gap-1.5 text-sm">
          {next.loss < next.win && n.upTo}
          <span className="text-4xl leading-none font-bold tabular-nums">{next.win}</span>
        </p>
      </div>
      {next.win > 0 ? (
        <>
          <dl className="space-y-1.5 border-t pt-2.5 text-[0.9375rem]">
            {[...next.parts, ...next.winParts].map(({ kind, points }) => (
              <div key={kind} className="flex justify-between gap-3">
                <dt>{t.competition.part[kind]}</dt>
                <dd className="font-semibold">
                  <Num>+{points}</Num>
                </dd>
              </div>
            ))}
          </dl>
          {next.loss > 0 && next.loss < next.win && <p className="rounded-lg bg-secondary px-3 py-2 text-sm">{n.evenLoss(next.loss)}</p>}
        </>
      ) : (
        <p className="text-sm">{n.none}</p>
      )}
      {weekBonus > 0 && <p className="text-xs text-muted-foreground">{n.weekBonus(weekBonus)}</p>}
    </section>
  );
}
