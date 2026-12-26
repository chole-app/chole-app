"use client";

import { Search, X } from "lucide-react";
import { AppLink as Link } from "@/components/app-link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useLayoutEffect, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { BallFireworks } from "@/components/ball-fireworks";
import { Delta } from "@/components/num";
import { PlayerAvatar } from "@/components/player-avatar";
import { gamesFrom, ScoreFields, type ScoreValue } from "@/components/score-fields";
import { Button } from "@/components/ui/button";
import { WhatsAppIcon } from "@/components/whatsapp-icon";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { matchesQuery } from "@/lib/i18n";
import { decodeDraft, DRAFT_KEYS, encodeDraft } from "@/lib/log-draft";
import { type Glicko, toRating, update } from "@/lib/rating/glicko2";
import { type BestOf, validateGames, validateSetScore } from "@/lib/validation/match";
import { useUrlString, writeUrlParams } from "@/lib/url-state";
import { localizedPath } from "@/lib/site";
import { whatsappUrl } from "@/lib/whatsapp";
import { confirmMatch, logMatch } from "@/server/actions/match";
import { ButtonLoading } from "@/components/ping-pong-loader";

export interface Opponent {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  avatarUrl: string | null;
  g: Glicko;
}

type LogModal =
  | { kind: "dup"; id: string; submittedByOpponent: boolean }
  | { kind: "logged"; id: string; phone: string | null; opponentName: string; scoreText: string; confirmHours: number };

const CLEAR_ALL = Object.fromEntries(["opp", "q", ...DRAFT_KEYS].map((k) => [k, null]));

export function LogMatch({
  me,
  opponents,
  recent,
  defaultBestOf,
  weights,
  today,
}: {
  me: Opponent;
  opponents: Opponent[];
  recent: string[];
  defaultBestOf: BestOf;
  /** How much each format counts (club setting; best of 3 = 1). */
  weights: Record<BestOf, number>;
  today: string;
}) {
  const { t, name, locale } = useT();
  const router = useRouter();
  // Opponent, search and the half-filled score live in the URL, so a reload lands on the same form.
  const sp = useSearchParams();
  const defaults = { bestOf: defaultBestOf, today };
  const blankScore = (): ScoreValue => ({ bestOf: defaultBestOf, score: null, games: [], showGames: false, playedOn: today });
  const [oppParam, setOppParam] = useUrlString("opp");
  const [query, setQuery] = useUrlString("q");
  const [value, setValueState] = useState<ScoreValue>(() =>
    sp.get("opp") ? decodeDraft((k) => sp.get(k), defaults) : blankScore(),
  );
  const [prevOppParam, setPrevOppParam] = useState(oppParam);
  const [error, setError] = useState<string | null>(null);
  const [modal, setModal] = useState<LogModal | null>(null);
  // Ping-pong fireworks, when the player logging the match is the one who won it.
  const [celebrate, setCelebrate] = useState(false);
  const endCelebration = useCallback(() => setCelebrate(false), []);
  // Next.js <Activity> keeps this page mounted when navigating away: close transient dialogs on hide
  // so returning to /log (via Back or nav) never traps the player in a stale confirmation dialog.
  useLayoutEffect(
    () => () => {
      setModal(null);
      setCelebrate(false);
    },
    [],
  );
  if (oppParam !== prevOppParam) {
    setPrevOppParam(oppParam);
    setValueState(oppParam ? decodeDraft((k) => sp.get(k), defaults) : blankScore());
    setError(null);
    // Clearing ?opp= after logging must leave the "Match logged" confirmation dialog open.
    setModal((m) => (m?.kind === "dup" ? null : m));
  }
  const setValue = (v: ScoreValue) => {
    setValueState(v);
    writeUrlParams(encodeDraft(v, defaults));
  };
  const oppId = opponents.some((o) => o.id === oppParam) ? oppParam : null;
  const setOppId = (id: string | null) => {
    if (id) return setOppParam(id);
    // Back to the picker: drop the opponent and the score that went with them.
    setValueState(blankScore());
    writeUrlParams(Object.fromEntries(DRAFT_KEYS.map((k) => [k, null])));
    setOppParam("");
  };
  const [pending, start] = useTransition();

  const opp = opponents.find((o) => o.id === oppId) ?? null;
  const byId = useMemo(() => new Map(opponents.map((o) => [o.id, o])), [opponents]);
  const results = useMemo(
    () => (query ? opponents.filter((o) => matchesQuery(o, query)).slice(0, 12) : []),
    [opponents, query],
  );

  const errText = (code: string) =>
    code === "phone_required"
      ? t.log.phoneNeeded
      : ((t.log.errors as Record<string, string>)[code] ?? (code === "already_updated" ? t.common.alreadyUpdated : t.common.error));

  const submit = (force = false) =>
    start(async () => {
      if (!opp || !value.score) return;
      setError(null);
      const games = gamesFrom(value);
      const local =
        validateSetScore(value.bestOf, value.score[0], value.score[1]) ?? validateGames(value.score[0], value.score[1], games);
      if (local) { setError(errText(local)); return; }
      let r: Awaited<ReturnType<typeof logMatch>>;
      try {
        r = await logMatch({
          opponentId: opp.id,
          bestOf: value.bestOf,
          setsMe: value.score[0],
          setsOpp: value.score[1],
          games,
          playedOn: value.playedOn,
          force,
        });
      } catch {
        setError(t.common.error);
        return;
      }
      if (!r.ok) { setError(errText(r.error)); return; }
      if (r.data.kind === "duplicate") {
        setModal({ kind: "dup", id: r.data.id, submittedByOpponent: r.data.submittedByOpponent });
        return;
      }
      const loggedModal: LogModal = {
        kind: "logged",
        id: r.data.id,
        phone: r.data.opponentPhone,
        opponentName: name(opp),
        scoreText: `${value.score[0]}-${value.score[1]}`,
        confirmHours: r.data.confirmHours,
      };
      // Logged: reset the form and URL immediately so Back or a reload lands on a fresh picker.
      setValueState(blankScore());
      writeUrlParams(CLEAR_ALL);
      setOppParam("");
      setQuery("");
      setModal(loggedModal);
      setCelebrate(value.score[0] > value.score[1]);
    });

  const confirmTheirs = (id: string) =>
    start(async () => {
      let r: Awaited<ReturnType<typeof confirmMatch>>;
      try {
        r = await confirmMatch(id);
      } catch {
        toast.error(t.common.error);
        return;
      }
      if (!r.ok) { toast.error(errText(r.error)); return; }
      setModal(null);
      setValueState(blankScore());
      writeUrlParams(CLEAR_ALL);
      setOppParam("");
      setQuery("");
      toast.success(t.matches.confirmedToast);
      router.push(localizedPath(locale, `/matches/${id}`));
    });

  let content: React.ReactNode;
  if (!opp) {
    content = (
      <div className="space-y-4">
        <p className="font-medium">{t.log.pickOpponent}</p>
        {recent.length > 0 && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">{t.log.recent}</p>
            <div className="flex flex-wrap gap-2">
              {recent.map((id) => {
                const o = byId.get(id)!;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setOppId(id)}
                    className="flex items-center gap-2 rounded-full border bg-card py-1 ps-1 pe-3 text-sm"
                  >
                    <PlayerAvatar id={o.id} name={name(o)} url={o.avatarUrl} size={28} />
                    {name(o)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
        <div className="relative">
          <Search className="absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.common.search}
            className="h-12 ps-9 text-base"
            autoFocus={recent.length === 0}
          />
        </div>
        {query && (
          <ul className="divide-y rounded-xl border bg-card">
            {results.length === 0 && <li className="p-3 text-sm text-muted-foreground">{t.common.noResults}</li>}
            {results.map((o) => (
              <li key={o.id}>
                <button type="button" onClick={() => setOppId(o.id)} className="flex w-full items-center gap-3 p-3 text-start">
                  <PlayerAvatar id={o.id} name={name(o)} url={o.avatarUrl} size={32} />
                  {name(o)}
                </button>
              </li>
            ))}
          </ul>
        )}
        {!query && (
          <ul className="divide-y rounded-xl border bg-card">
            {[...opponents]
              .sort((a, b) => name(a).localeCompare(name(b)))
              .map((o) => (
                <li key={o.id}>
                  <button type="button" onClick={() => setOppId(o.id)} className="flex w-full items-center gap-3 p-3 text-start">
                    <PlayerAvatar id={o.id} name={name(o)} url={o.avatarUrl} size={32} />
                    {name(o)}
                  </button>
                </li>
              ))}
          </ul>
        )}
        <p className="text-xs text-muted-foreground">{t.log.onlyRegistered}</p>
      </div>
    );
  } else {
    const meSide = { id: me.id, name: name(me), avatarUrl: me.avatarUrl };
    const oppSide = { id: opp.id, name: name(opp), avatarUrl: opp.avatarUrl };
    const r0 = toRating(me.g);
    const winDelta = toRating(update(me.g, opp.g, 1, weights[value.bestOf])) - r0;
    const loseDelta = toRating(update(me.g, opp.g, 0, weights[value.bestOf])) - r0;

    content = (
      <div className="space-y-5">
        <div className="flex items-center gap-3 rounded-xl border bg-card p-3">
          <PlayerAvatar id={opp.id} name={oppSide.name} url={opp.avatarUrl} size={40} />
          <div className="flex-1">
            <p className="text-xs text-muted-foreground">{t.log.opponent}</p>
            <p className="font-medium">{oppSide.name}</p>
          </div>
          <Button variant="ghost" size="icon" onClick={() => setOppId(null)} aria-label={t.common.back}>
            <X className="size-4" />
          </Button>
        </div>

        <div className="rounded-xl border bg-card p-3">
          <p className="mb-2 text-sm font-medium">
            {t.log.whatIf} <span className="font-normal text-muted-foreground">· {t.log.bestOf(value.bestOf)}</span>
          </p>
          <div className="grid grid-cols-2 gap-2 text-center text-sm">
            <div className="rounded-lg bg-muted p-2">
              <p className="text-muted-foreground">{t.log.ifWin}</p>
              <Delta value={winDelta} className="text-lg font-semibold" />
            </div>
            <div className="rounded-lg bg-muted p-2">
              <p className="text-muted-foreground">{t.log.ifLose}</p>
              <Delta value={loseDelta} className="text-lg font-semibold" />
            </div>
          </div>
        </div>

        <ScoreFields value={value} onChange={setValue} me={meSide} opponent={oppSide} today={today} />

        {error && <p className="text-sm text-destructive">{error}</p>}
        <Button className="h-12 w-full text-base" disabled={!value.score || pending} onClick={() => submit(false)}>
          {pending ? <ButtonLoading /> : t.log.submit}
        </Button>
      </div>
    );
  }

  return (
    <>
      {content}
      <Dialog open={modal !== null} onOpenChange={(o) => !o && setModal(null)}>
        <DialogContent>
          {modal?.kind === "dup" && (
            <>
              <DialogHeader>
                <DialogTitle>{t.log.duplicateTitle}</DialogTitle>
                <DialogDescription>
                  <Link href={`/matches/${modal.id}`} onClick={() => setModal(null)} className="underline">
                    /matches/{modal.id.slice(0, 8)}
                  </Link>
                </DialogDescription>
              </DialogHeader>
              <DialogFooter className="gap-2 sm:flex-col">
                {modal.submittedByOpponent && (
                  <Button onClick={() => confirmTheirs(modal.id)} disabled={pending}>
                    {pending ? <ButtonLoading /> : t.log.confirmTheirs}
                  </Button>
                )}
                <Button variant="outline" onClick={() => submit(true)} disabled={pending}>
                  {t.log.logAnother}
                </Button>
              </DialogFooter>
            </>
          )}
          {modal?.kind === "logged" && (
            <>
              <DialogHeader>
                <DialogTitle>{t.log.logged}</DialogTitle>
                <DialogDescription>{t.log.loggedBody(modal.opponentName, modal.confirmHours)}</DialogDescription>
              </DialogHeader>
              <DialogFooter className="flex-col gap-2 sm:flex-col">
                <Button asChild className="bg-[#25D366] text-white hover:bg-[#1ebe5b]">
                  <a
                    href={whatsappUrl(
                      t.log.whatsappText(
                        modal.opponentName,
                        modal.scoreText,
                        `${window.location.origin}${localizedPath(locale, `/matches/${modal.id}`)}`,
                      ),
                      modal.phone,
                    )}
                    target="_blank"
                    rel="noreferrer"
                  >
                    <WhatsAppIcon className="size-5" />
                    <span className="min-w-0 truncate">{t.log.askToApprove(modal.opponentName)}</span>
                  </a>
                </Button>
                <Button
                  variant="outline"
                  onClick={() => {
                    const id = modal.id;
                    setModal(null);
                    router.push(localizedPath(locale, `/matches/${id}`));
                  }}
                >
                  {t.log.done}
                </Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>
      {celebrate && <BallFireworks onDone={endCelebration} />}
    </>
  );
}
