"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { AppLink } from "@/components/app-link";
import { Countdown } from "@/components/countdown";
import { useT } from "@/components/i18n-provider";
import { MatchDate, StatusBadge } from "@/components/match-row";
import { Delta, Num } from "@/components/num";
import { PlayerAvatar } from "@/components/player-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { runAction } from "@/lib/action-client";
import { errorText } from "@/lib/error-text";
import { matchesQuery } from "@/lib/i18n";
import { localizedPath } from "@/lib/site";
import { useUrlString } from "@/lib/url-state";
import { adminMatchTransition } from "@/server/actions/admin";
import type { MatchStatus, PublicMatch } from "@/server/queries";
import { Score } from "@/components/score";

type Transition = Parameters<typeof adminMatchTransition>[1];

/** The one-click status changes for a match in this status (Edit stays on the match page). */
function transitionsFor(status: MatchStatus, hasMergedPlayer = false): { kind: Transition; destructive?: boolean }[] {
  if (status === "pending") {
    return hasMergedPlayer
      ? [{ kind: "void", destructive: true }]
      : [{ kind: "force_confirm" }, { kind: "void", destructive: true }];
  }
  if (status === "disputed") {
    return hasMergedPlayer
      ? [{ kind: "resolve_void", destructive: true }]
      : [{ kind: "resolve_confirm" }, { kind: "resolve_void", destructive: true }];
  }
  if (status === "confirmed") return [{ kind: "void", destructive: true }];
  if (status === "voided") return hasMergedPlayer ? [] : [{ kind: "unvoid" }];
  return [];
}

/** Confirm / void straight from a list, without opening the match. */
export function QuickActions({
  id,
  status,
  hasMergedPlayer = false,
  className,
}: {
  id: string;
  status: MatchStatus;
  hasMergedPlayer?: boolean;
  className?: string;
}) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const label: Record<Transition, string> = {
    force_confirm: t.admin.forceConfirm,
    void: t.admin.void,
    resolve_confirm: t.admin.resolveConfirm,
    resolve_void: t.admin.resolveVoid,
    unvoid: t.admin.unvoid,
  };
  const items = transitionsFor(status, hasMergedPlayer);
  if (items.length === 0) return null;
  return (
    <div className={`flex flex-wrap gap-1.5 ${className ?? ""}`} onClick={(e) => e.stopPropagation()}>
      {items.map(({ kind, destructive }) => (
        <Button
          key={kind}
          size="sm"
          variant={destructive ? "outline" : "default"}
          className={destructive ? "text-destructive" : undefined}
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await runAction(() => adminMatchTransition(id, kind));
              if (!r) return;
              if (r.ok) return void toast.success(t.admin.saved);
              // On success the action's response already carries the updated page.
              toast.error(errorText(t, r.error));
              router.refresh();
            })
          }
        >
          {label[kind]}
        </Button>
      ))}
    </div>
  );
}

export interface TablePlayer {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  avatarUrl: string | null;
  mergedInto: string | null;
}

const STATUSES: MatchStatus[] = ["confirmed", "pending", "disputed", "voided", "cancelled"];
const PAGE = 50;

/** Desktop: every recent match in a searchable, filterable table with actions on each row. */
export function AdminMatchesTable({
  matches,
  players,
  deltas,
}: {
  matches: PublicMatch[];
  players: Record<string, TablePlayer>;
  /** Rating change per match for [player A, player B], when it counted. */
  deltas: Record<string, [number, number]>;
}) {
  const { t, locale, name } = useT();
  const router = useRouter();
  const [q, setQ] = useUrlString("mq");
  const [status, setStatus] = useUrlString("ms");
  const [shown, setShown] = useState(PAGE);

  const named = useMemo(
    () =>
      matches.filter((m) => {
        const a = players[m.a];
        const b = players[m.b];
        return (a && matchesQuery(a, q)) || (b && matchesQuery(b, q));
      }),
    [matches, players, q],
  );
  const counts = useMemo(() => {
    const c = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<MatchStatus, number>;
    for (const m of named) c[m.status]++;
    return c;
  }, [named]);
  const list = status ? named.filter((m) => m.status === status) : named;
  const th = "px-3 py-2 text-start font-medium";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setShown(PAGE);
          }}
          placeholder={t.admin.filter}
          className="max-w-xs"
        />
        <div className="flex flex-wrap gap-1.5" role="group">
          <Button
            size="sm"
            variant={status ? "outline" : "default"}
            aria-pressed={!status}
            className="rounded-full"
            onClick={() => setStatus("")}
          >
            {t.admin.showAll}
            <span className="tabular-nums opacity-70">{named.length}</span>
          </Button>
          {STATUSES.filter((s) => counts[s] > 0 || status === s).map((s) => (
            <Button
              key={s}
              size="sm"
              variant={status === s ? "default" : "outline"}
              aria-pressed={status === s}
              className="rounded-full"
              onClick={() => {
                setStatus(status === s ? "" : s);
                setShown(PAGE);
              }}
            >
              {t.matches[s]}
              <span className="tabular-nums opacity-70">{counts[s]}</span>
            </Button>
          ))}
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border bg-card">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
            <tr>
              <th className={th}>{t.admin.colDate}</th>
              <th className={th}>{t.admin.colWinner}</th>
              <th className={`${th} text-center`}>{t.admin.colScore}</th>
              <th className={th}>{t.admin.colLoser}</th>
              <th className={th}>{t.matches.games}</th>
              <th className={th}>{t.admin.colStatus}</th>
              <th className={th} />
            </tr>
          </thead>
          <tbody className="divide-y">
            {list.slice(0, shown).map((m) => {
              const aWon = m.setsA > m.setsB;
              const w = players[aWon ? m.a : m.b];
              const l = players[aWon ? m.b : m.a];
              const d = deltas[m.id];
              const [wd, ld] = d ? (aWon ? d : [d[1], d[0]]) : [null, null];
              if (!w || !l) return null;
              const submitter = m.submittedBy ? players[m.submittedBy] : null;
              const games = m.games?.map((g) => (aWon ? `${g.a}-${g.b}` : `${g.b}-${g.a}`)).join(", ");
              const href = localizedPath(locale, `/matches/${m.id}`);
              const hasMergedPlayer = Boolean(w.mergedInto || l.mergedInto);
              return (
                <tr
                  key={m.id}
                  className={`cursor-pointer hover:bg-muted/40 ${m.status === "voided" || m.status === "cancelled" ? "opacity-60" : ""}`}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
                      window.open(href, "_blank", "noopener");
                      return;
                    }
                    if (window.getSelection()?.toString()) return;
                    router.push(href);
                  }}
                >
                  <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">
                    <AppLink href={`/matches/${m.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline">
                      <MatchDate playedOn={m.playedOn} createdAt={m.createdAt} locale={locale} />
                    </AppLink>
                  </td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2">
                      <PlayerAvatar id={w.id} name={name(w)} url={w.avatarUrl} size={24} />
                      <span className="font-semibold">{name(w)}</span>
                      <Delta value={wd} className="text-xs" />
                    </span>
                  </td>
                  <td className="px-3 py-2 text-center">
                    <Score className="rounded-md bg-muted px-2 py-0.5 font-bold" winner={Math.max(m.setsA, m.setsB)} loser={Math.min(m.setsA, m.setsB)} />
                  </td>
                  <td className="px-3 py-2">
                    <span className="flex items-center gap-2">
                      <PlayerAvatar id={l.id} name={name(l)} url={l.avatarUrl} size={24} />
                      <span className="text-muted-foreground">{name(l)}</span>
                      <Delta value={ld} className="text-xs" />
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs text-muted-foreground">
                    {games ? <Num>{games}</Num> : "—"}
                  </td>
                  <td className="px-3 py-2 text-xs">
                    <span className="flex flex-col items-start gap-0.5">
                      {m.status === "confirmed" ? (
                        <span className="text-muted-foreground">{t.matches.confirmed}</span>
                      ) : (
                        <StatusBadge status={m.status} t={t} />
                      )}
                      {m.status === "pending" && m.autoConfirmAt && <Countdown at={m.autoConfirmAt} className="text-xs" />}
                      <span className="text-muted-foreground">
                        {m.confirmSource === "import"
                          ? t.matches.imported
                          : submitter
                            ? t.matches.loggedBy(name(submitter))
                            : null}
                      </span>
                    </span>
                  </td>
                  <td className="px-3 py-2">
                    {/* One-click actions only for the queues; voiding a confirmed match is done on its page. */}
                    {(m.status === "pending" || m.status === "disputed") && (
                      <QuickActions id={m.id} status={m.status} hasMergedPlayer={hasMergedPlayer} className="justify-end" />
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {list.length === 0 && <p className="p-6 text-center text-sm text-muted-foreground">{t.admin.noMatches}</p>}
      </div>
      {list.length > shown && (
        <Button variant="outline" className="w-full" onClick={() => setShown((n) => n + PAGE)}>
          {t.admin.showMore(list.length - shown)}
        </Button>
      )}
    </div>
  );
}
