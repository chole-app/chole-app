import { Num } from "@/components/num";
import type { MatchPoints } from "@/lib/competition";
import type { Dict } from "@/lib/i18n";

/** On a match's page, for its players: the prize points the match gave me, and what for. Never the opponent's. */
export function MatchPointsCard({ t, points }: { t: Dict; points: MatchPoints & { state: "earned" | "pending" | "ifConfirmed" } }) {
  const c = t.competition;
  const rows: [string, number][] = [
    ...points.parts.map((p): [string, number] => [c.part[p.kind], p.points]),
    ...(points.weekBonus > 0 ? [[c.played, points.weekBonus] as [string, number]] : []),
  ];
  return (
    <section className="space-y-2.5 rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-semibold">{c.match.title}</h2>
          <p className="text-xs text-muted-foreground">{c.match.private}</p>
        </div>
        <Num className="text-3xl leading-none font-bold">{points.total > 0 ? `+${points.total}` : 0}</Num>
      </div>
      {points.total > 0 ? (
        <>
          <dl className="space-y-1.5 border-t pt-2.5 text-[0.9375rem]">
            {rows.map(([label, n]) => (
              <div key={label} className="flex justify-between gap-3">
                <dt>{label}</dt>
                <dd className="font-semibold">
                  <Num>+{n}</Num>
                </dd>
              </div>
            ))}
          </dl>
          {points.state !== "earned" && <p className="text-xs text-muted-foreground">{c.match[points.state]}</p>}
        </>
      ) : (
        <p className="text-sm">{c.match.none}</p>
      )}
    </section>
  );
}
