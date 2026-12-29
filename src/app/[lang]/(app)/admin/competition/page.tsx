import { AppLink as Link } from "@/components/app-link";
import { monthName, prizeText } from "@/components/competition";
import { Button } from "@/components/ui/button";
import { COMPETITION_NUMBERS, type CompetitionNumber, PRIZES } from "@/lib/competition";
import { monthOf, monthStart, nextMonth } from "@/lib/dates";
import { formatDay, nameIn } from "@/lib/i18n";
import { adminSetCompetitionNumber } from "@/server/actions/competition";
import { requireAdminPage } from "@/server/auth";
import { getDraws, nextUndrawn, openMatchesIn, readCompetitionConfig } from "@/server/competition";
import { getT } from "@/server/i18n";
import { getRatings } from "@/server/queries";
import { NumberSettingForm } from "../settings/settings-form";
import { DrawButton, FirstMonthForm, PrizeSelect, StaffForm, VisibleSwitch } from "./competition-client";

const GROUPS: ["points" | "limits" | "overrides" | "draws" | "prizes", CompetitionNumber[]][] = [
  ["points", ["match_points", "win_points", "first_opponent_points", "week_points"]],
  ["limits", ["weekly_limit", "opponent_limit"]],
  // Given even when the match is over a limit (scoreMonth).
  ["overrides", ["first_ever_points", "week_opponent_points", "upset_points", "upset_gap"]],
  ["draws", ["draw1_places", "draw2_places", "rest_months"]],
  ["prizes", ["membership_discount_pct", "drinks_ils", "replacement_ils"]],
];

export default async function AdminCompetitionPage() {
  await requireAdminPage("/admin/competition");
  const [{ t, locale }, config, r] = await Promise.all([getT(), readCompetitionConfig(), getRatings()]);
  const c = t.competition;
  const a = c.admin;
  const draws = await getDraws(r.byId);
  const due = nextUndrawn(config, draws, r.today);
  const open = due ? await openMatchesIn(due) : 0;
  const upcoming = [monthOf(r.today), config.first_month].sort()[1];
  const last = draws.at(-1);
  const name = (id: string) => (r.byId[id] ? nameIn(r.byId[id], locale) : "?");
  const staff = config.excluded_players.filter((id) => r.byId[id]).map((id) => ({ id, name: name(id) }));
  const others = r.players
    .filter((p) => p.status === "active" && !p.mergedInto && !config.excluded_players.includes(p.id))
    .map((p) => ({ id: p.id, name: nameIn(p, locale) }))
    .sort((x, y) => x.name.localeCompare(y.name, locale));

  const card = "divide-y rounded-xl border bg-card";
  const heading = "text-sm font-semibold text-muted-foreground";
  return (
    <div className="space-y-5 lg:max-w-2xl">
      <div className={card}>
        <Setting title={a.visible} hint={a.visibleHint}>
          <VisibleSwitch visible={config.visible} />
        </Setting>
        <Setting title={a.firstMonth} hint={a.firstMonthHint}>
          <FirstMonthForm month={config.first_month} />
        </Setting>
        <section className="space-y-2 px-3 py-2.5">
          <h2 className="text-sm font-medium">{a.staff}</h2>
          <StaffForm staff={staff} others={others} />
          <p className="text-xs leading-snug text-muted-foreground">{a.staffHint}</p>
        </section>
      </div>

      <section className="space-y-2">
        <h2 className={heading}>{a.draw}</h2>
        <div className={card}>
          <div className="space-y-2 px-3 py-2.5 text-sm">
            {due ? (
              <>
                <p>{a.ready(monthName(t, due))}</p>
                {open > 0 && <p className="text-destructive">{a.open(open)}</p>}
                <div className="flex flex-wrap gap-2">
                  <Button asChild variant="outline">
                    <Link href={`/competition?m=${due}`}>{a.check}</Link>
                  </Button>
                  <DrawButton month={due} label={monthName(t, due)} />
                </div>
              </>
            ) : (
              <p className="text-muted-foreground">
                {a.nothingToDraw(monthName(t, upcoming), formatDay(t, monthStart(nextMonth(upcoming))))}
              </p>
            )}
          </div>
          {last && (
            <div className="space-y-2 px-3 py-2.5 text-sm">
              <h3 className="font-medium">{c.resultsOf(monthName(t, last.month))}</h3>
              {last.winners.length === 0 && <p className="text-muted-foreground">{a.noWinner}</p>}
              {last.winners.map((w) => (
                <div key={w.draw} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span>
                    {c.draw(w.draw)}: <span className="font-medium">{name(w.playerId)}</span>
                  </span>
                  <PrizeSelect
                    month={last.month}
                    draw={w.draw}
                    prize={w.prize}
                    label={a.prizeOf(name(w.playerId))}
                    options={PRIZES.map((p) => ({ value: p, label: prizeText(t, p, last.rules) }))}
                  />
                </div>
              ))}
              <p className="text-xs leading-snug text-muted-foreground">{a.prizeHint}</p>
            </div>
          )}
        </div>
      </section>

      <p className="text-xs leading-snug text-muted-foreground">{a.settingsHint}</p>
      {GROUPS.map(([group, keys]) => (
        <section key={group} className="space-y-2">
          <h2 className={heading}>{a.groups[group]}</h2>
          {group === "overrides" && <p className="text-xs leading-snug text-muted-foreground">{a.overridesHint}</p>}
          <div className={card}>
            {keys.map((key) => {
              const [title, hint] = a.fields[key];
              const { min, max } = COMPETITION_NUMBERS[key];
              return (
                <Setting key={key} title={title} hint={hint}>
                  <NumberSettingForm
                    save={adminSetCompetitionNumber.bind(null, key)}
                    value={config[key]}
                    min={min}
                    max={max}
                    label={title}
                  />
                </Setting>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

function Setting({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="space-y-1 px-3 py-2.5">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <h3 className="text-sm font-medium">{title}</h3>
        {children}
      </div>
      <p className="text-xs leading-snug text-muted-foreground">{hint}</p>
    </section>
  );
}
