"use client";

import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Download,
  Pencil,
  RefreshCw,
  X,
} from "lucide-react";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import {
  contactValid,
  EmailInput,
  PhoneInput,
  phoneForInput,
} from "@/components/contact-inputs";
import { AvatarEditor } from "@/components/avatar-editor";
import { PlayerAvatar } from "@/components/player-avatar";
import { formatPhoneLocal, toCsv } from "@/lib/contact";
import { CLUB_TZ, clubDateTime } from "@/lib/dates";
import {
  gamesFrom,
  ScoreFields,
  type ScoreValue,
} from "@/components/score-fields";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useUrlString } from "@/lib/url-state";
import { dictFor, matchesQuery, nameIn } from "@/lib/i18n";
import { localizedPath, SITE_URL } from "@/lib/site";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { whatsappUrl } from "@/lib/whatsapp";
import {
  adminAddPlayer,
  adminEnterMatch,
  adminMergePlayers,
  adminRefreshRatings,
  adminSetClubStaff,
  adminSetPlayerStatus,
  adminSetRole,
  adminUpdatePlayer,
} from "@/server/actions/admin";
import { runAction } from "@/lib/action-client";
import { errorText } from "@/lib/error-text";
import type { ActionResult } from "@/server/auth";
import type { AdminPlayer } from "@/server/admin-queries";

export function RefreshRatingsButton() {
  const { t } = useT();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await runAction(() => adminRefreshRatings());
          if (!r) return;
          if (!r.ok) return void toast.error(errorText(t, r.error));
          toast.success(t.admin.refreshed);
        })
      }
    >
      <RefreshCw className="size-4" aria-hidden />
      {t.admin.refreshRatings}
    </Button>
  );
}

interface Pickable {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  avatarUrl: string | null;
}

function PlayerSelect({
  players,
  value,
  onChange,
  label,
  exclude,
}: {
  players: Pickable[];
  value: string | null;
  onChange: (id: string) => void;
  label: string;
  exclude?: string | null;
}) {
  const { t, name } = useT();
  const [q, setQ] = useState("");
  const selected = players.find((p) => p.id === value);
  const list = players
    .filter((p) => p.id !== exclude && matchesQuery(p, q))
    .slice(0, 8);
  return (
    <div className="space-y-1.5">
      <Label>{label}</Label>
      {selected ? (
        <button
          type="button"
          onClick={() => onChange("")}
          className="flex w-full items-center gap-2 rounded-lg border bg-card p-2 text-start"
        >
          <PlayerAvatar
            id={selected.id}
            name={name(selected)}
            url={selected.avatarUrl}
            size={28}
          />
          {name(selected)}
        </button>
      ) : (
        <>
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t.common.search}
          />
          {q && (
            <ul className="max-h-48 divide-y overflow-y-auto rounded-lg border bg-card">
              {list.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => onChange(p.id)}
                    className="flex w-full items-center gap-2 p-2 text-start"
                  >
                    <PlayerAvatar
                      id={p.id}
                      name={name(p)}
                      url={p.avatarUrl}
                      size={24}
                    />
                    {name(p)}
                  </button>
                </li>
              ))}
              {list.length === 0 && (
                <li className="p-2 text-sm text-muted-foreground">
                  {t.common.noResults}
                </li>
              )}
            </ul>
          )}
        </>
      )}
    </div>
  );
}

/** Admin match entry: any two registered players, confirmed immediately. */
export function EnterMatch({
  players,
  today,
}: {
  players: Pickable[];
  today: string;
}) {
  const { t, name, locale } = useT();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => () => setOpen(false), []);
  const [a, setA] = useState<string | null>(null);
  const [b, setB] = useState<string | null>(null);
  const [value, setValue] = useState<ScoreValue>({
    bestOf: 5,
    score: null,
    games: [],
    showGames: false,
    playedOn: today,
  });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const A = players.find((p) => p.id === a);
  const B = players.find((p) => p.id === b);
  const reset = () => {
    setA(null);
    setB(null);
    setValue({ bestOf: 5, score: null, games: [], showGames: false, playedOn: today });
    setError(null);
  };
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t.admin.enterMatch}</Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (!next) reset();
        }}
      >
        <DialogContent className="max-h-[90dvh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{t.admin.enterMatch}</DialogTitle>
            <DialogDescription>{t.log.onlyRegistered}</DialogDescription>
          </DialogHeader>
          <PlayerSelect
            players={players}
            value={a}
            onChange={(id) => setA(id || null)}
            label={t.admin.playerA}
            exclude={b}
          />
          <PlayerSelect
            players={players}
            value={b}
            onChange={(id) => setB(id || null)}
            label={t.admin.playerB}
            exclude={a}
          />
          {A && B && (
            <ScoreFields
              value={value}
              onChange={setValue}
              me={{ id: A.id, name: name(A), avatarUrl: A.avatarUrl }}
              opponent={{ id: B.id, name: name(B), avatarUrl: B.avatarUrl }}
              today={today}
              minDate="2000-01-01"
              thirdPerson
            />
          )}
          {error && <p className="text-sm text-destructive">{error}</p>}
          <DialogFooter>
            <Button
              disabled={!A || !B || !value.score || pending}
              onClick={() =>
                start(async () => {
                  if (!A || !B || !value.score) return;
                  setError(null);
                  const r = await runAction(() =>
                    adminEnterMatch({
                      playerA: A.id,
                      playerB: B.id,
                      bestOf: value.bestOf,
                      setsA: value.score![0],
                      setsB: value.score![1],
                      games: gamesFrom(value),
                      playedOn: value.playedOn,
                    }),
                  );
                  if (!r) return;
                  if (!r.ok) return void setError(errorText(t, r.error));
                  toast.success(t.admin.saved);
                  setOpen(false);
                  reset();
                  router.push(localizedPath(locale, `/matches/${r.data.id}`));
                })
              }
            >
              {t.common.save}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function PlayerForm({
  initial,
  onSave,
  emailLocked,
}: {
  initial: {
    displayName: string;
    displayNameHe: string;
    email: string;
    phone: string;
  };
  onSave: (v: typeof initial) => Promise<string | null>;
  emailLocked?: boolean;
}) {
  const { t } = useT();
  const [v, setV] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const field = (
    key: "displayName" | "displayNameHe",
    label: string,
    dir: "ltr" | "rtl",
  ) => (
    <div className="space-y-1.5">
      <Label htmlFor={`pf-${key}`}>{label}</Label>
      <Input
        id={`pf-${key}`}
        dir={dir}
        maxLength={60}
        value={v[key]}
        onChange={(e) => setV({ ...v, [key]: e.target.value })}
      />
    </div>
  );
  return (
    <div className="space-y-3">
      {field("displayName", t.settings.nameEn, "ltr")}
      {field("displayNameHe", t.settings.nameHe, "rtl")}
      <div className="space-y-1.5">
        <Label htmlFor="pf-email">{t.admin.email}</Label>
        <EmailInput
          id="pf-email"
          value={v.email}
          disabled={emailLocked}
          onChange={(email) => setV({ ...v, email })}
        />
        {emailLocked && (
          <p className="text-xs text-muted-foreground">{t.admin.emailLocked}</p>
        )}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="pf-phone">{t.settings.phone}</Label>
        <PhoneInput
          id="pf-phone"
          value={v.phone}
          onChange={(phone) => setV({ ...v, phone })}
        />
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button
        className="w-full"
        disabled={pending}
        onClick={() => {
          const phone = v.phone;
          if (!contactValid(v.email, phone)) return setError(t.admin.fixFields);
          start(async () => {
            setError(null);
            const err = await onSave({ ...v, phone });
            setError(err);
          });
        }}
      >
        {t.common.save}
      </Button>
    </div>
  );
}

type ProfileField = "photo" | "phone" | "email" | "nameHe";

/** What a player's profile is still missing: photo, phone, email or Hebrew name. */
function missingFields(p: AdminPlayer): ProfileField[] {
  const out: ProfileField[] = [];
  if (!p.avatarUrl) out.push("photo");
  if (!p.phone) out.push("phone");
  if (!p.email) out.push("email");
  if (!p.displayNameHe) out.push("nameHe");
  return out;
}

/** Ladder activity for a player with an active account (deactivated ones have none). */
export interface PlayerActivity {
  active: boolean;
  lastPlayed: string | null;
}

const FIELDS: ProfileField[] = ["photo", "phone", "email", "nameHe"];

/**
 * The filter chips: one optional choice per group (kept in the URL under the group's key), and the
 * groups combine, e.g. Active + Never logged in = people who play but haven't joined yet.
 */
const GROUPS = {
  act: ["active", "inactive"],
  prof: ["complete", "incomplete"],
  login: ["in", "never"],
  missing: FIELDS,
} as const;
type Group = keyof typeof GROUPS;
type Filters = Record<Group, string>;
const GROUP_KEYS = Object.keys(GROUPS) as Group[];

type SortKey = "name" | "recent" | "last" | "missing";
/** Direction each column sorts in on its first click. */
const SORT_FIRST: Record<SortKey, 1 | -1> = { recent: -1, name: 1, last: -1, missing: -1 };
/** Used when the URL has no ?sort=. */
const DEFAULT_SORT: SortKey = "recent";
const SORT_KEYS = Object.keys(SORT_FIRST) as SortKey[];

/** Computes the next filter state, enforcing mutual exclusion between "complete" and "missing". */
function nextFilters(sel: Filters, g: Group, v: string): Filters {
  const next: Filters = { ...sel, [g]: v };
  if (g === "missing" && v && next.prof === "complete") next.prof = "";
  if (g === "prof" && v === "complete") next.missing = "";
  return next;
}

function SortTh({
  k,
  by,
  dir,
  onSort,
  children,
}: {
  k: SortKey;
  by: SortKey;
  dir: 1 | -1;
  onSort: (k: SortKey) => void;
  children: React.ReactNode;
}) {
  const on = k === by;
  return (
    <th
      className="px-3 py-2 text-start font-medium"
      aria-sort={on ? (dir === 1 ? "ascending" : "descending") : undefined}
    >
      <button
        type="button"
        onClick={() => onSort(k)}
        className={`inline-flex items-center gap-1 hover:text-foreground ${on ? "text-foreground" : ""}`}
      >
        {children}
        {on ? (
          dir === 1 ? (
            <ArrowUp className="size-3" aria-hidden />
          ) : (
            <ArrowDown className="size-3" aria-hidden />
          )
        ) : (
          <ArrowUpDown className="size-3 opacity-40" aria-hidden />
        )}
      </button>
    </th>
  );
}

export function PlayersAdmin({
  players,
  activity,
  meId,
  inactiveAfterDays,
}: {
  players: AdminPlayer[];
  activity: Record<string, PlayerActivity>;
  meId: string;
  inactiveAfterDays: number;
}) {
  const { t, name, locale } = useT();
  const [q, setQ] = useUrlString("q");
  const [activeSel, setAct] = useUrlString("act");
  const [prof, setProf] = useUrlString("prof");
  const [login, setLogin] = useUrlString("login");
  const [missingParam, setMissing] = useUrlString("missing");
  const [sortParam, setSortParam] = useUrlString("sort");
  const sel: Filters = { act: activeSel, prof, login, missing: missingParam };
  const setters: Record<Group, (v: string) => void> = {
    act: setAct,
    prof: setProf,
    login: setLogin,
    missing: setMissing,
  };
  const anyFilter = GROUP_KEYS.some((g) => sel[g]);
  const pick = (g: Group, v: string) => {
    const next = nextFilters(sel, g, sel[g] === v ? "" : v);
    for (const k of GROUP_KEYS) {
      if (next[k] !== sel[k]) setters[k](next[k]);
    }
  };
  const clearAll = () => GROUP_KEYS.forEach((g) => setters[g](""));
  /** Search text and every filter chip. */
  const clearFilters = () => {
    setQ("");
    clearAll();
  };
  const sortKey: SortKey = SORT_KEYS.find((k) => k === sortParam.replace(/^-/, "")) ?? DEFAULT_SORT;
  const sortDir: 1 | -1 = sortParam
    ? sortParam.startsWith("-")
      ? -1
      : 1
    : SORT_FIRST[sortKey];
  const sortBy = (k: SortKey) => {
    const dir = k === sortKey ? (sortDir === 1 ? -1 : 1) : SORT_FIRST[k];
    setSortParam(k === DEFAULT_SORT && dir === SORT_FIRST[k] ? "" : `${dir === -1 ? "-" : ""}${k}`);
  };
  const [editing, setEditing] = useState<AdminPlayer | "new" | null>(null);
  // From the live list, so a photo saved in the dialog shows there right away.
  const editingPhoto = editing && editing !== "new" ? (players.find((p) => p.id === editing.id) ?? editing) : null;
  const [merging, setMerging] = useState<AdminPlayer | null>(null);
  useLayoutEffect(
    () => () => {
      setEditing(null);
      setMerging(null);
    },
    [],
  );
  const [mergeTarget, setMergeTarget] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const test = useMemo(() => {
    const is: Record<Group, (p: AdminPlayer, v: string) => boolean> = {
      act: (p, v) => activity[p.id]?.active === (v === "active"),
      prof: (p, v) => (missingFields(p).length === 0) === (v === "complete"),
      login: (p, v) => p.registered === (v === "in"),
      missing: (p, v) => missingFields(p).includes(v as ProfileField),
    };
    return is;
  }, [activity]);
  const named = useMemo(
    () => players.filter((p) => matchesQuery(p, q)),
    [players, q],
  );
  const passes = (p: AdminPlayer, f: Filters) =>
    GROUP_KEYS.every((g) => !f[g] || test[g](p, f[g]));
  // A chip's count is how many you'd see if you picked it, given the name and the other groups' picks.
  const countFor = (g: Group, v: string) => {
    const next = nextFilters(sel, g, v);
    return named.filter((p) => passes(p, next)).length;
  };
  const list = useMemo(() => {
    const out = named.filter((p) => passes(p, sel));
    const last = (p: AdminPlayer) => activity[p.id]?.lastPlayed ?? "";
    const recent = (p: AdminPlayer) => (p.recent ? new Date(p.recent.at).getTime() : null);
    const cmp: Record<SortKey, (a: AdminPlayer, b: AdminPlayer) => number> = {
      name: (a, b) => name(a).localeCompare(name(b), locale),
      // Never played sorts after everyone either way.
      last: (a, b) =>
        !last(a) !== !last(b)
          ? (last(a) ? -1 : 1) * sortDir
          : last(a).localeCompare(last(b)),
      // No activity sorts after everyone either way too.
      recent: (a, b) => {
        const [x, y] = [recent(a), recent(b)];
        if (x === null || y === null) return ((x === null ? 1 : 0) - (y === null ? 1 : 0)) * sortDir;
        return x - y;
      },
      missing: (a, b) => missingFields(a).length - missingFields(b).length,
    };
    return out.sort(
      (a, b) =>
        cmp[sortKey](a, b) * sortDir || name(a).localeCompare(name(b), locale),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [named, test, activeSel, prof, login, missingParam, sortKey, sortDir, activity, locale]);
  const sortLabel: Record<SortKey, string> = {
    name: t.admin.colPlayer,
    recent: t.admin.colRecent,
    last: t.admin.colLastMatch,
    missing: t.admin.colMissing,
  };
  const label: Record<Group, Record<string, string>> = {
    act: { active: t.admin.showActive, inactive: t.admin.showInactive },
    prof: { complete: t.admin.showComplete, incomplete: t.admin.incompleteOnly },
    login: { in: t.admin.showLoggedIn, never: t.admin.showNeverLoggedIn },
    missing: t.admin.missingField,
  };
  const hint = activeSel === "active" ? t.admin.activeHint(inactiveAfterDays) : activeSel === "inactive" ? t.admin.inactiveHint(inactiveAfterDays) : null;

  /** WhatsApp invite in the player's own language: a direct chat if we have their number. */
  const inviteUrl = (p: AdminPlayer) => {
    const d = dictFor(p.preferredLang);
    return whatsappUrl(
      d.admin.inviteText(
        nameIn(p, p.preferredLang),
        `${SITE_URL}${localizedPath(p.preferredLang, "/login")}`,
      ),
      p.phone,
    );
  };

  const exportCsv = () => {
    const rows = [
      [
        t.admin.colPlayer,
        t.admin.colNameHe,
        t.admin.email,
        t.admin.colPhone,
        t.admin.colLogin,
        t.admin.colStatus,
        t.admin.colLastMatch,
        t.admin.colRecent,
        t.admin.colMissing,
      ],
      ...list.map((p) => [
        p.displayName,
        p.displayNameHe ?? "",
        p.email ?? "",
        formatPhoneLocal(p.phone),
        p.registered ? t.admin.registered : t.admin.notRegistered,
        p.status === "deactivated" ? t.admin.deactivated : activity[p.id]?.active ? t.admin.showActive : t.admin.showInactive,
        activity[p.id]?.lastPlayed ?? "",
        p.recent ? `${t.admin.recentKind[p.recent.kind]} ${clubDateTime(p.recent.at)}` : "",
        missingText(p),
      ]),
    ];
    const url = URL.createObjectURL(new Blob([toCsv(rows)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `chole-players-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };
  const dayFmt = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-GB", {
        dateStyle: "medium",
        timeZone: "UTC",
      }),
    [locale],
  );
  const lastMatch = (p: AdminPlayer) => {
    const a = activity[p.id];
    if (!a) return "—";
    return a.lastPlayed
      ? dayFmt.format(new Date(`${a.lastPlayed}T00:00:00Z`))
      : t.admin.never;
  };
  const timeFmt = useMemo(
    () =>
      new Intl.DateTimeFormat(locale === "he" ? "he-IL" : "en-GB", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: CLUB_TZ,
      }),
    [locale],
  );
  const recentWhen = (p: AdminPlayer) => (p.recent ? timeFmt.format(new Date(p.recent.at)) : "");
  const missingText = (p: AdminPlayer) =>
    missingFields(p)
      .map((f) => t.admin.missingField[f])
      .join(", ");

  const act = (fn: () => Promise<ActionResult<unknown>>) =>
    start(async () => {
      const r = await runAction(fn);
      if (!r) return;
      if (!r.ok) return void toast.error(errorText(t, r.error));
      toast.success(t.admin.saved);
    });

  const actions = (p: AdminPlayer) => (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          size="sm"
          variant="ghost"
          disabled={pending}
          aria-label={t.admin.action}
        >
          ⋯
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={() => setEditing(p)}>
          {t.admin.editPlayer}
        </DropdownMenuItem>
        {!p.registered && p.status === "active" && (
          <DropdownMenuItem asChild className="lg:hidden">
            <a href={inviteUrl(p)} target="_blank" rel="noopener noreferrer">
              <WhatsAppIcon className="size-4 text-[#25D366]" />
              {t.admin.invite}
            </a>
          </DropdownMenuItem>
        )}
        {p.status === "active" ? (
          <DropdownMenuItem
            disabled={p.id === meId}
            onSelect={() =>
              act(() => adminSetPlayerStatus(p.id, "deactivated"))
            }
          >
            {t.admin.deactivate}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            onSelect={() => act(() => adminSetPlayerStatus(p.id, "active"))}
          >
            {t.admin.reactivate}
          </DropdownMenuItem>
        )}
        {p.role === "admin" ? (
          <DropdownMenuItem
            onSelect={() => act(() => adminSetRole(p.id, "player"))}
          >
            {t.admin.removeAdmin}
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem
            disabled={p.status !== "active"}
            onSelect={() => act(() => adminSetRole(p.id, "admin"))}
          >
            {t.admin.makeAdmin}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => act(() => adminSetClubStaff(p.id, !p.clubStaff))}>
          {p.clubStaff ? t.admin.removeStaff : t.admin.makeStaff}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={() => {
            setMergeTarget(null);
            setMerging(p);
          }}
        >
          {t.admin.merge}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  const badges = (p: AdminPlayer) => (
    <>
      {p.role === "admin" && (
        <Badge className="ms-2" variant="secondary">
          {t.admin.admin}
        </Badge>
      )}
      {p.clubStaff && (
        <Badge className="ms-2" variant="secondary" title={t.admin.staffHint}>
          {t.admin.staff}
        </Badge>
      )}
      {p.status === "deactivated" && (
        <Badge className="ms-2" variant="outline">
          {t.admin.deactivated}
        </Badge>
      )}
    </>
  );

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1 lg:max-w-sm">
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t.admin.filter}
            className="pe-9"
          />
          {q && (
            <button
              type="button"
              onClick={() => setQ("")}
              aria-label={t.admin.clearSearch}
              className="absolute inset-y-0 end-0 flex w-9 items-center justify-center rounded-e-md text-muted-foreground hover:text-foreground"
            >
              <X className="size-4" aria-hidden />
            </button>
          )}
        </div>
        <Button
          variant="outline"
          className="hidden lg:ms-auto lg:inline-flex"
          disabled={list.length === 0}
          onClick={exportCsv}
        >
          <Download className="size-4" aria-hidden />
          {t.admin.exportCsv}
        </Button>
        <Button onClick={() => setEditing("new")}>{t.admin.addPlayer}</Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <Button
          size="sm"
          variant={anyFilter ? "outline" : "default"}
          aria-pressed={!anyFilter}
          className="rounded-full"
          onClick={clearAll}
        >
          {t.admin.showAll}
          <span className="tabular-nums opacity-70">{named.length}</span>
        </Button>
        {GROUP_KEYS.map((g) => (
          <div key={g} role="group" className="flex flex-wrap items-center gap-1.5">
            {g === "missing" && (
              <span className="text-xs text-muted-foreground">{t.admin.missing}</span>
            )}
            {GROUPS[g].map((v) => (
              <Button
                key={v}
                size="sm"
                variant={sel[g] === v ? "default" : "outline"}
                aria-pressed={sel[g] === v}
                className="rounded-full"
                onClick={() => pick(g, v)}
              >
                {label[g][v]}
                <span className="tabular-nums opacity-70">{countFor(g, v)}</span>
              </Button>
            ))}
          </div>
        ))}
        {(anyFilter || q) && (
          <Button size="sm" variant="ghost" className="rounded-full text-muted-foreground" onClick={clearFilters}>
            <X className="size-3.5" aria-hidden />
            {t.admin.clearFilters}
          </Button>
        )}
      </div>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      {/* Phone: the list has no column headers to sort by. */}
      <div className="flex items-center gap-2 lg:hidden">
        <Label htmlFor="player-sort" className="shrink-0">
          {t.admin.sortBy}
        </Label>
        <select
          id="player-sort"
          value={sortKey}
          onChange={(e) => sortBy(e.target.value as SortKey)}
          className="h-9 min-w-0 flex-1 rounded-md border bg-background px-2 text-base"
        >
          {SORT_KEYS.map((k) => (
            <option key={k} value={k}>
              {sortLabel[k]}
            </option>
          ))}
        </select>
        <Button
          size="icon"
          variant="outline"
          onClick={() => sortBy(sortKey)}
          aria-label={sortDir === 1 ? t.admin.sortAsc : t.admin.sortDesc}
          title={sortDir === 1 ? t.admin.sortAsc : t.admin.sortDesc}
        >
          {sortDir === 1 ? <ArrowUp className="size-4" aria-hidden /> : <ArrowDown className="size-4" aria-hidden />}
        </Button>
      </div>

      {list.length === 0 ? (
        <p className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
          {t.admin.noResults}
        </p>
      ) : (
        <>
          {/* Phone: a compact list. */}
          <ul className="divide-y rounded-xl border bg-card lg:hidden">
            {list.map((p) => (
              <li
                key={p.id}
                className={`flex items-center gap-3 p-3 ${p.status === "deactivated" ? "opacity-60" : ""}`}
              >
                <PlayerAvatar
                  id={p.id}
                  name={name(p)}
                  url={p.avatarUrl}
                  size={36}
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium">
                    {name(p)}
                    {badges(p)}
                  </p>
                  <p className="truncate text-xs text-muted-foreground">
                    <bdi>
                      {[p.email, formatPhoneLocal(p.phone)]
                        .filter(Boolean)
                        .join(" · ") || "—"}
                    </bdi>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {p.registered ? t.admin.registered : t.admin.notRegistered}
                    {(activeSel || sortKey === "last") &&
                      ` · ${t.admin.colLastMatch}: ${lastMatch(p)}`}
                  </p>
                  {sortKey === "recent" && p.recent && (
                    <p className="text-xs text-muted-foreground">
                      {t.admin.recentKind[p.recent.kind]} · <bdi>{recentWhen(p)}</bdi>
                    </p>
                  )}
                  {(prof === "incomplete" || missingParam || sortKey === "missing") && missingText(p) && (
                    <p className="text-xs text-destructive">
                      {t.admin.missing} {missingText(p)}
                    </p>
                  )}
                </div>
                {actions(p)}
              </li>
            ))}
          </ul>

          {/* Desktop: a table with everything at a glance and Edit one click away. */}
          <div className="hidden overflow-x-auto rounded-xl border bg-card lg:block">
            <table className="w-full text-sm">
              <thead className="border-b bg-muted/50 text-start text-xs text-muted-foreground">
                <tr>
                  <SortTh k="name" by={sortKey} dir={sortDir} onSort={sortBy}>
                    {t.admin.colPlayer}
                  </SortTh>
                  <th className="px-3 py-2 text-start font-medium">
                    {t.admin.colContact}
                  </th>
                  <SortTh k="recent" by={sortKey} dir={sortDir} onSort={sortBy}>
                    {t.admin.colRecent}
                  </SortTh>
                  <SortTh k="last" by={sortKey} dir={sortDir} onSort={sortBy}>
                    {t.admin.colLastMatch}
                  </SortTh>
                  <SortTh k="missing" by={sortKey} dir={sortDir} onSort={sortBy}>
                    {t.admin.colMissing}
                  </SortTh>
                  <th className="px-3 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y">
                {list.map((p) => {
                  const missing = missingText(p);
                  return (
                    <tr
                      key={p.id}
                      className={`hover:bg-muted/40 ${p.status === "deactivated" ? "opacity-60" : ""}`}
                    >
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-3">
                          <PlayerAvatar
                            id={p.id}
                            name={name(p)}
                            url={p.avatarUrl}
                            size={32}
                          />
                          <div className="min-w-0">
                            <p className="font-medium">
                              {p.displayName}
                              {badges(p)}
                            </p>
                            {p.displayNameHe && (
                              <p
                                className="text-xs text-muted-foreground"
                                dir="rtl"
                              >
                                {p.displayNameHe}
                              </p>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {p.email || p.phone ? (
                          <>
                            {p.email && (
                              <p dir="ltr" className="text-start">
                                {p.email}
                              </p>
                            )}
                            {p.phone && (
                              <p dir="ltr" className="text-start text-muted-foreground">
                                {formatPhoneLocal(p.phone)}
                              </p>
                            )}
                          </>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-xs whitespace-nowrap">
                        {p.recent ? (
                          <>
                            <p>{t.admin.recentKind[p.recent.kind]}</p>
                            <p className="text-muted-foreground">{recentWhen(p)}</p>
                          </>
                        ) : (
                          <span className="text-muted-foreground">
                            {p.registered ? t.admin.registered : t.admin.notRegistered}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-xs whitespace-nowrap text-muted-foreground">
                        {lastMatch(p)}
                      </td>
                      <td className="px-3 py-2 text-xs">
                        {missing ? (
                          <span className="text-destructive">{missing}</span>
                        ) : (
                          <span className="text-muted-foreground">
                            {t.admin.complete}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex justify-end gap-1">
                          {!p.registered && p.status === "active" && (
                            <Button size="icon-sm" variant="outline" asChild>
                              <a
                                href={inviteUrl(p)}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={`${t.admin.invite}: ${name(p)}`}
                                title={p.phone ? t.admin.invite : `${t.admin.invite} (${t.admin.inviteNoPhone})`}
                              >
                                <WhatsAppIcon className="size-4 text-[#25D366]" />
                              </a>
                            </Button>
                          )}
                          <Button
                            size="icon-sm"
                            variant="outline"
                            disabled={pending}
                            onClick={() => setEditing(p)}
                            aria-label={`${t.admin.editPlayer}: ${name(p)}`}
                            title={t.admin.editPlayer}
                          >
                            <Pencil className="size-4" aria-hidden />
                          </Button>
                          {actions(p)}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      <Dialog open={!!editing} onOpenChange={(o) => !o && setEditing(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {editing === "new" ? t.admin.addPlayer : t.admin.editPlayer}
            </DialogTitle>
          </DialogHeader>
          {editingPhoto && (
            <AvatarEditor
              key={`photo-${editingPhoto.id}`}
              id={editingPhoto.id}
              name={name(editingPhoto)}
              avatarUrl={editingPhoto.avatarUrl}
              asAdmin
              errorText={(code) => errorText(t, code)}
            />
          )}
          {editing && (
            <PlayerForm
              key={editing === "new" ? "new" : editing.id}
              emailLocked={editing !== "new" && editing.registered}
              initial={
                editing === "new"
                  ? { displayName: "", displayNameHe: "", email: "", phone: "" }
                  : {
                      displayName: editing.displayName,
                      displayNameHe: editing.displayNameHe ?? "",
                      email: editing.email ?? "",
                      phone: phoneForInput(editing.phone),
                    }
              }
              onSave={async (v) => {
                const r = await runAction(() =>
                  editing === "new"
                    ? adminAddPlayer(v)
                    : adminUpdatePlayer(editing.id, v),
                );
                if (!r) return null;
                if (!r.ok) return errorText(t, r.error);
                toast.success(t.admin.saved);
                setEditing(null);
                return null;
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!merging} onOpenChange={(o) => !o && setMerging(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.admin.mergeTitle}</DialogTitle>
            <DialogDescription>
              {merging && t.admin.mergeBody(name(merging))}
            </DialogDescription>
          </DialogHeader>
          {merging && (
            <PlayerSelect
              players={players.filter((p) => p.id !== merging.id)}
              value={mergeTarget}
              onChange={(id) => setMergeTarget(id || null)}
              label={t.admin.mergeTarget}
            />
          )}
          <DialogFooter>
            <Button
              variant="destructive"
              disabled={!mergeTarget || pending}
              onClick={() => {
                if (!merging || !mergeTarget) return;
                const src = merging.id;
                setMerging(null);
                act(async () => {
                  const r = await adminMergePlayers(src, mergeTarget);
                  if (!r.ok && r.error === "both_logins")
                    return { ok: false, error: "both_logins" };
                  return r;
                });
              }}
            >
              {t.admin.merge}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
