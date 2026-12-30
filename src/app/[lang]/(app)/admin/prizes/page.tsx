import { monthName } from "@/components/competition";
import { activeMonth, COMPETITION_NUMBERS, ILS_PER_POINT, rulesFor } from "@/lib/competition";
import { clubToday, monthOf } from "@/lib/dates";
import { formatDay, nameIn } from "@/lib/i18n";
import { adminSetCompetitionNumber, adminSetIlsPerPoint } from "@/server/actions/competition";
import { requireAdminPage } from "@/server/auth";
import { getPrizes, getRedemptions, readCompetitionConfig } from "@/server/competition";
import { getT } from "@/server/i18n";
import { getRatings } from "@/server/queries";
import { NumberSettingForm } from "../settings/settings-form";
import {
  type AdminRedemptionRow,
  FirstMonthForm,
  PrizeCatalog,
  RedemptionsList,
  ScrollToRedemptions,
  StaffForm,
  VisibleSwitch,
} from "./prizes-client";

type ScoringField =
  | "match_points"
  | "win_points"
  | "first_opponent_points"
  | "week_points"
  | "weekly_limit"
  | "opponent_limit"
  | "first_ever_points"
  | "week_opponent_points"
  | "upset_points"
  | "upset_win_points"
  | "upset_gap";

const GROUPS: ["points" | "limits" | "overrides", ScoringField[]][] = [
  ["points", ["match_points", "win_points", "first_opponent_points", "week_points"]],
  ["limits", ["weekly_limit", "opponent_limit"]],
  // Given even when the match is over a limit (scoreMonth).
  ["overrides", ["first_ever_points", "week_opponent_points", "upset_points", "upset_win_points", "upset_gap"]],
];

export default async function AdminCompetitionPage() {
  await requireAdminPage("/admin/prizes");
  const currentMonth = monthOf(clubToday());
  const [{ t, locale }, config, r, prizes] = await Promise.all([
    getT(),
    readCompetitionConfig(),
    getRatings(),
    getPrizes(false),
  ]);
  const redemptions = await getRedemptions(r.byId);
  const c = t.competition;
  const a = c.admin;
  const name = (id: string) => (r.byId[id] ? nameIn(r.byId[id], locale) : "?");
  const staff = config.excluded_players.filter((id) => r.byId[id]).map((id) => ({ id, name: name(id) }));
  const others = r.players
    .filter((p) => p.status === "active" && !p.mergedInto && !config.excluded_players.includes(p.id))
    .map((p) => ({ id: p.id, name: nameIn(p, locale) }))
    .sort((x, y) => x.name.localeCompare(y.name, locale));

  // A change waits for the next month: show what still counts until then.
  const inForce = rulesFor(activeMonth(clubToday(), config), config);
  const monthActive = redemptions.filter((x) => x.month === currentMonth && x.status !== "cancelled");
  const budgetUsed = monthActive.reduce((sum, x) => sum + x.costIls, 0);
  const budgetPct = config.monthly_budget_ils > 0 ? Math.min(100, Math.round((budgetUsed / config.monthly_budget_ils) * 100)) : 100;
  const monthlyUsed: Record<string, number> = {};
  for (const x of monthActive) monthlyUsed[x.prizeId] = (monthlyUsed[x.prizeId] ?? 0) + 1;

  const sortedRedemptions: AdminRedemptionRow[] = [
    ...redemptions.filter((x) => x.status === "pending"),
    ...redemptions.filter((x) => x.status !== "pending").slice(0, 30),
  ].map((x) => ({
    id: x.id,
    playerName: name(x.playerId),
    prizeName: locale === "he" ? x.prizeNameHe : x.prizeNameEn,
    pointsCost: x.pointsCost,
    costIls: x.costIls,
    status: x.status,
    dateLabel: formatDay(t, x.redeemedAt.slice(0, 10)),
  }));

  const card = "divide-y rounded-xl border bg-card";
  const heading = "text-sm font-semibold text-muted-foreground";
  return (
    <div className="space-y-6 lg:max-w-2xl">
      <div className={card}>
        <Setting title={a.visible} hint={a.visibleHint}>
          <VisibleSwitch visible={config.visible} />
        </Setting>
        <Setting title={a.firstMonth} hint={a.firstMonthHint}>
          <FirstMonthForm month={config.first_month} />
        </Setting>
        <Setting title={a.ilsPerPoint} hint={a.ilsPerPointHint}>
          <NumberSettingForm
            save={adminSetIlsPerPoint}
            value={config.ils_per_point}
            min={ILS_PER_POINT.min}
            max={ILS_PER_POINT.max}
            decimals={2}
            label={a.ilsPerPoint}
          />
        </Setting>
        <section className="space-y-2 px-3 py-2.5">
          <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
            <h3 className="text-sm font-medium">{a.budget}</h3>
            <NumberSettingForm
              save={adminSetCompetitionNumber.bind(null, "monthly_budget_ils")}
              value={config.monthly_budget_ils}
              min={COMPETITION_NUMBERS.monthly_budget_ils.min}
              max={COMPETITION_NUMBERS.monthly_budget_ils.max}
              label={a.budget}
            />
          </div>
          <p className="text-xs leading-snug text-muted-foreground">{a.budgetHint}</p>
          <div className="space-y-1 pt-0.5">
            <div className="flex items-center justify-between text-xs">
              <span>{a.budgetUsed(budgetUsed, config.monthly_budget_ils, monthName(t, currentMonth))}</span>
              <span className="tabular-nums">{budgetPct}%</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-secondary">
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${budgetPct}%` }} />
            </div>
          </div>
        </section>
        <section className="space-y-2 px-3 py-2.5">
          <h2 className="text-sm font-medium">{a.staff}</h2>
          <StaffForm staff={staff} others={others} />
          <p className="text-xs leading-snug text-muted-foreground">{a.staffHint}</p>
        </section>
      </div>

      <section className="scroll-mt-20 space-y-2">
        <h2 className={heading}>{a.redemptionsHeading}</h2>
        <ScrollToRedemptions />
        <div className="overflow-hidden rounded-xl border bg-card">
          <RedemptionsList rows={sortedRedemptions} />
        </div>
      </section>

      <section className="space-y-2">
        <PrizeCatalog prizes={prizes} currentMonth={currentMonth} monthlyUsed={monthlyUsed} ilsPerPoint={config.ils_per_point} />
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
                <Setting key={key} title={title} hint={inForce[key] === config[key] ? hint : `${hint} ${a.stillThisMonth(inForce[key])}`}>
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
