"use client";

import { useDeferredValue, useMemo, useState } from "react";
import { useT } from "@/components/i18n-provider";
import { Num } from "@/components/num";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { COMPETITION_NUMBERS, type CompetitionRules, ILS_PER_POINT, isIlsPerPoint, pointsFor } from "@/lib/competition";
import { PROFILES, profilePoints, RECENT_MONTHS, type RecentPlay, recentPace, waitFor } from "@/lib/prize-forecast";

/** The settings that change the pace, in the order of the settings page. */
const FIELDS = ["week_points", "week_opponent_points", "upset_points", "upset_win_points", "upset_gap"] as const;
/** The budget estimate: this many of each typical player, 20 in all. */
const PLAYERS_EACH = 5;
type Field = (typeof FIELDS)[number] | "ils_per_point";

export function Forecast({
  rules: live,
  ilsPerPoint: liveIls,
  prizes,
  recent,
  names,
}: {
  rules: CompetitionRules;
  ilsPerPoint: number;
  prizes: { id: string; name: string; costIls: number }[];
  recent: RecentPlay;
  /** The players to show: active, not staff. */
  names: Record<string, string>;
}) {
  const { t } = useT();
  const a = t.competition.admin;
  const f = a.forecast;
  /** What was typed; anything missing or not allowed falls back to the live value. */
  const [typed, setTyped] = useState<Partial<Record<Field, string>>>({});

  const number = (k: (typeof FIELDS)[number]) => {
    const n = Number(typed[k]);
    const { min, max } = COMPETITION_NUMBERS[k];
    return typed[k]?.trim() && Number.isInteger(n) && n >= min && n <= max ? n : live[k];
  };
  const typedIls = Number(typed.ils_per_point);
  const ils = typed.ils_per_point?.trim() && isIlsPerPoint(typedIls) ? typedIls : liveIls;
  const rules: CompetitionRules = { ...live, ...Object.fromEntries(FIELDS.map((k) => [k, number(k)])) };
  const changed = ils !== liveIls || FIELDS.some((k) => rules[k] !== live[k]);

  // Scoring is redone for every change: keep typing smooth.
  const key = useDeferredValue(JSON.stringify(rules));
  const { profiles, pace } = useMemo(() => {
    const now = JSON.parse(key) as CompetitionRules;
    return {
      profiles: PROFILES.map((p) => ({ ...p, perMonth: profilePoints(now, p.opponents) })),
      pace: recentPace(recent, now).filter((x) => names[x.playerId]),
    };
  }, [key, recent, names]);

  const wait = (costIls: number, perMonth: number) => {
    const w = waitFor(pointsFor(costIls, ils), perMonth);
    return w ? f[w.unit](w.n) : f.never;
  };
  const points = (costIls: number) => t.competition.store.pointsCost(pointsFor(costIls, ils));
  const monthlyIls = Math.round(pace.reduce((sum, x) => sum + x.perMonth, 0) * ils);

  const field = (k: Field, title: string, value: number, min: number, max: number, step: number) => (
    <label key={k} className="flex flex-col justify-end gap-1 text-sm lg:flex-row lg:items-center lg:justify-between lg:gap-2">
      <span className="leading-snug">{title}</span>
      <Input
        type="number"
        inputMode={step < 1 ? "decimal" : "numeric"}
        min={min}
        max={max}
        step={step}
        value={typed[k] ?? String(value)}
        onChange={(e) => setTyped((x) => ({ ...x, [k]: e.target.value }))}
        className="tabular-nums lg:h-8 lg:w-20 lg:shrink-0 lg:px-2"
      />
    </label>
  );

  // The club's cost if all the typical players came: PLAYERS_EACH of each kind.
  const costs = profiles.map((p) => p.perMonth * PLAYERS_EACH * ils);
  const cost = Math.round(costs.reduce((sum, x) => sum + x, 0));
  const budget = live.monthly_budget_ils;

  const box = "overflow-x-auto rounded-xl border bg-card";
  const heading = "text-sm font-semibold text-muted-foreground";
  const td = "px-2 py-2 lg:py-1.5 lg:whitespace-nowrap";
  const th = "px-2 py-2 lg:py-1.5 text-start first:ps-3 align-bottom font-medium";
  const first = "sticky start-0 z-10 bg-card";
  return (
    <div className="space-y-5 lg:space-y-3">
      <p className="text-sm leading-relaxed text-muted-foreground lg:hidden">{f.intro}</p>

      {/* Desktop: the numbers stay beside the results, so both are on the screen together. */}
      <div className="space-y-6 lg:grid lg:grid-cols-[17rem_minmax(0,1fr)] lg:items-start lg:gap-6 lg:space-y-0">
        <section className="space-y-2 lg:sticky lg:top-18">
          <h2 className={heading}>{f.tryIt}</h2>
          <div className="grid grid-cols-2 gap-x-3 gap-y-3 rounded-xl border bg-card p-3 sm:grid-cols-3 lg:grid-cols-1 lg:gap-y-2">
            {field("ils_per_point", a.ilsPerPoint, liveIls, ILS_PER_POINT.min, ILS_PER_POINT.max, 0.01)}
            {FIELDS.map((k) => field(k, a.fields[k][0], live[k], COMPETITION_NUMBERS[k].min, COMPETITION_NUMBERS[k].max, 1))}
          </div>
          {changed && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-accent/40 bg-accent/10 px-3 py-2.5 text-sm">
              <span className="min-w-0 flex-1 basis-52">{f.changed}</span>
              <Button type="button" size="sm" variant="outline" onClick={() => setTyped({})}>
                {f.reset}
              </Button>
            </div>
          )}
          <p className="hidden text-xs leading-snug text-muted-foreground lg:block">{f.intro}</p>
        </section>

        <div className="space-y-6 lg:space-y-3">
          <section className="space-y-2">
            <h2 className={heading}>{f.budget(PLAYERS_EACH * PROFILES.length)}</h2>
            <div className="space-y-2 rounded-xl border bg-card px-3 py-2.5">
              <p className="flex flex-wrap items-baseline justify-between gap-x-3 text-sm">
                <span className="text-lg font-bold">{f.budgetCost(cost)}</span>
                <span className={cost > budget ? "font-medium text-destructive" : "text-muted-foreground"}>
                  {cost > budget ? f.budgetOver(cost - budget, budget) : f.budgetWithin(budget)}
                </span>
              </p>
              <div className="h-2 overflow-hidden rounded-full bg-secondary">
                <div
                  className={`h-full rounded-full ${cost > budget ? "bg-destructive" : "bg-accent"}`}
                  style={{ width: `${budget > 0 ? Math.min(100, (cost / budget) * 100) : 100}%` }}
                />
              </div>
            </div>
          </section>

          <section className="space-y-2">
            <h2 className={heading}>{f.typical}</h2>
            <div className={box}>
              <table className="w-full text-sm">
                <thead className="border-b">
                  <tr>
                    <th className={`${th} ${first}`}>{f.prize}</th>
                    {profiles.map((p) => (
                      <th key={p.visits} className={`${th} min-w-14`}>
                        {f.visits(p.visits)}
                        <span className="block text-xs font-normal text-muted-foreground">{f.opponents(p.opponents)}</span>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {prizes.map((x) => (
                    <tr key={x.id}>
                      <th className={`${th} ${first} min-w-24 align-middle`}>
                        {x.name}
                        <span className="block text-xs font-normal text-muted-foreground lg:ms-2 lg:inline-block">
                          {points(x.costIls)} · <Num>{`₪${x.costIls}`}</Num>
                        </span>
                      </th>
                      {profiles.map((p) => (
                        <td key={p.visits} className={td}>
                          {wait(x.costIls, p.perMonth)}
                        </td>
                      ))}
                    </tr>
                  ))}
                  <tr className="text-muted-foreground">
                    <th className={`${th} ${first}`}>{f.perMonth}</th>
                    {profiles.map((p) => (
                      <td key={p.visits} className={`${td} tabular-nums`}>
                        {Math.round(p.perMonth)}
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <th className={`${th} ${first}`}>{f.playersEach(PLAYERS_EACH)}</th>
                    {costs.map((x, i) => (
                      <td key={PROFILES[i].visits} className={`${td} tabular-nums`}>
                        <Num>{`₪${Math.round(x)}`}</Num>
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>
            <p className="text-xs leading-snug text-muted-foreground">
              {f.typicalNote} {f.limits}
            </p>
            <p className="text-xs leading-snug text-muted-foreground">{f.budgetNote(PLAYERS_EACH)}</p>
          </section>

          <section className="space-y-2">
            <h2 className={heading}>{f.real}</h2>
            {pace.length === 0 ? (
              <p className="text-sm text-muted-foreground">{f.realEmpty}</p>
            ) : (
              <>
                <p className="text-sm">{f.value(monthlyIls, live.monthly_budget_ils)}</p>
                <div className={box}>
                  <table className="w-full text-sm">
                    <thead className="border-b">
                      <tr>
                        <th className={`${th} ${first}`}>{f.player}</th>
                        <th className={th}>{f.perMonth}</th>
                        {prizes.map((x) => (
                          <th key={x.id} className={`${th} min-w-20`}>
                            {x.name}
                            <span className="block text-xs font-normal text-muted-foreground">{points(x.costIls)}</span>
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {pace.map((p) => (
                        <tr key={p.playerId}>
                          <th className={`${th} ${first} max-w-36 truncate`}>{names[p.playerId]}</th>
                          <td className={`${td} tabular-nums`}>{Math.round(p.perMonth)}</td>
                          {prizes.map((x) => (
                            <td key={x.id} className={td}>
                              {wait(x.costIls, p.perMonth)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
            <p className="text-xs leading-snug text-muted-foreground">{f.realNote(RECENT_MONTHS)}</p>
          </section>
        </div>
      </div>
    </div>
  );
}
