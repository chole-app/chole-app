"use client";

import { ChevronRight } from "lucide-react";
import { useState } from "react";
import { AppLink as Link } from "@/components/app-link";
import { useT } from "@/components/i18n-provider";
import { PlayerAvatar } from "@/components/player-avatar";
import { Input } from "@/components/ui/input";
import type { PointBalance } from "@/lib/competition";
import { matchesQuery, nameIn } from "@/lib/i18n";

export interface PlayerPointsRow extends PointBalance {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  avatarUrl: string | null;
  staff: boolean;
}

const SORTS = ["available", "earned", "spent", "name"] as const;
type Sort = (typeof SORTS)[number];

export function PlayerPointsList({ rows }: { rows: PlayerPointsRow[] }) {
  const { t, locale } = useT();
  const a = t.competition.admin.playerPoints;
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<Sort>("available");
  const list = rows
    .filter((x) => matchesQuery(x, q))
    .sort((x, y) => (sort === "name" ? 0 : y[sort] - x[sort] || y.earned - x.earned) || nameIn(x, locale).localeCompare(nameIn(y, locale), locale));

  return (
    <div className="space-y-4">
      <div className="flex gap-2">
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={a.search} aria-label={a.search} className="flex-1" />
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as Sort)}
          aria-label={t.admin.sortBy}
          className="h-9 rounded-md border bg-background px-2 text-base md:text-sm"
        >
          {SORTS.map((k) => (
            <option key={k} value={k}>
              {a.sort[k]}
            </option>
          ))}
        </select>
      </div>
      {list.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">{t.admin.noResults}</p>
      ) : (
        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
          {list.map((x) => (
            <li key={x.id}>
              <Link href={`/prizes/players/${x.id}`} className="flex items-center gap-3 px-3 py-2.5 hover:bg-muted/50">
                <PlayerAvatar id={x.id} name={nameIn(x, locale)} url={x.avatarUrl} size={36} />
                <div className="min-w-0 flex-1">
                  <p className="flex items-center gap-1.5">
                    <span className="truncate font-medium">{nameIn(x, locale)}</span>
                    {x.staff && <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 text-xs">{t.competition.store.status.staff}</span>}
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {x.earned || x.spent
                      ? [a.earned(x.earned), a.spent(x.spent), ...(x.held ? [a.held(x.held)] : [])].join(" · ")
                      : a.none}
                  </p>
                </div>
                <span className="text-lg font-semibold tabular-nums">{x.available}</span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
