"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { AppLink } from "@/components/app-link";
import { markReplaceNav } from "@/components/back-button";
import { DisputeCountdown } from "@/components/countdown";
import { useT } from "@/components/i18n-provider";
import { ButtonLoading } from "@/components/ping-pong-loader";
import { Score } from "@/components/score";
import { gamesFrom, ScoreFields, type ScoreValue } from "@/components/score-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import type { Dict } from "@/lib/i18n";
import type { BestOf, GameScore } from "@/lib/validation/match";
import { adminEditMatch, adminMatchTransition } from "@/server/actions/admin";
import { cancelMatch, confirmMatch, disputeMatch, editMatch } from "@/server/actions/match";

export function errorText(t: Dict, code: string) {
  if (code === "already_updated") return t.common.alreadyUpdated;
  if (code === "dispute_closed") return t.matches.disputeClosed;
  if (code === "not_allowed" || code === "not_admin") return t.common.notAllowed;
  if (code === "last_admin") return t.admin.lastAdmin;
  if (code === "email_taken") return t.admin.emailTaken;
  if (code === "both_logins") return t.admin.bothLogins;
  if (code === "email_locked") return t.admin.emailLocked;
  if (code === "phone_required") return t.welcome.phoneRequired;
  if (code === "invalid_phone") return t.welcome.invalidPhone;
  if (code === "invalid_email") return t.login.invalidEmail;
  if (code === "name_required") return t.welcome.nameRequired;
  if (code === "prize_unavailable") return t.competition.errors.prizeUnavailable;
  if (code === "budget_exhausted") return t.competition.errors.budgetExhausted;
  if (code === "out_of_stock") return t.competition.errors.outOfStock;
  if (code === "user_year_limit") return t.competition.errors.userYearLimit;
  if (code === "user_lifetime_limit") return t.competition.errors.userLifetimeLimit;
  if (code === "insufficient_points") return t.competition.errors.insufficientPoints;
  if (code === "upload_missing") return t.competition.errors.uploadMissing;
  return (t.log.errors as Record<string, string>)[code] ?? t.common.error;
}

interface MatchFields {
  bestOf: BestOf;
  setsA: number;
  setsB: number;
  games: GameScore[] | null;
  playedOn: string;
}

interface Side {
  id: string;
  name: string;
  avatarUrl: string | null;
}

function toScoreValue(m: MatchFields): ScoreValue {
  return {
    bestOf: m.bestOf,
    score: [m.setsA, m.setsB],
    games: (m.games ?? []).map((g) => ({ me: String(g.a), opp: String(g.b) })),
    showGames: !!m.games?.length,
    playedOn: m.playedOn,
  };
}

function EditDialog({
  open,
  onOpenChange,
  match,
  a,
  b,
  today,
  minDate,
  onSave,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  match: MatchFields;
  a: Side;
  b: Side;
  today: string;
  minDate?: string;
  onSave: (v: ScoreValue) => Promise<string | null>;
}) {
  const thirdPerson = minDate !== undefined;
  const { t } = useT();
  const [value, setValue] = useState<ScoreValue>(() => toScoreValue(match));
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t.matches.edit}</DialogTitle>
        </DialogHeader>
        <ScoreFields value={value} onChange={setValue} me={a} opponent={b} today={today} minDate={minDate} thirdPerson={thirdPerson} />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button
            disabled={!value.score || pending}
            onClick={() =>
              start(async () => {
                const err = await onSave(value);
                if (err) setError(err);
                else onOpenChange(false);
              })
            }
          >
            {t.common.save}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Runs a player's match action with its toasts. */
function usePlayerAction() {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const act = (fn: () => Promise<{ ok: boolean; error?: string }>, success: string) =>
    start(async () => {
      let r: { ok: boolean; error?: string };
      try {
        r = await fn();
      } catch {
        toast.error(t.common.error);
        router.refresh();
        return;
      }
      if (r.ok) return void toast.success(success);
      // On success the action's response already carries the updated page; on an error (e.g. the
      // match changed meanwhile) refresh to show what happened.
      toast.error(errorText(t, (r as { error: string }).error));
      router.refresh();
    });
  return { pending, act };
}

function DisputeDialog({
  open,
  onOpenChange,
  pending,
  onSend,
  note,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  pending: boolean;
  onSend: (reason: string) => void;
  note?: string;
}) {
  const { t } = useT();
  const [reason, setReason] = useState("");
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t.matches.dispute}</DialogTitle>
          <DialogDescription>{t.matches.disputeReason}</DialogDescription>
        </DialogHeader>
        <Textarea
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          maxLength={500}
          rows={3}
          aria-label={t.matches.disputeReason}
        />
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
        <DialogFooter>
          <Button
            variant="destructive"
            disabled={pending}
            onClick={() => {
              onOpenChange(false);
              onSend(reason);
            }}
          >
            {t.matches.sendDispute}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** A match that already counts: either player can still dispute it until the club's deadline. */
export function LateDispute({ matchId, until }: { matchId: string; until: string }) {
  const { t } = useT();
  const { pending, act } = usePlayerAction();
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => () => setOpen(false), []);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <DisputeCountdown at={until} />
      <Button variant="outline" className="h-11" disabled={pending} onClick={() => setOpen(true)}>
        {pending ? <ButtonLoading /> : t.matches.dispute}
      </Button>
      <DisputeDialog
        open={open}
        onOpenChange={setOpen}
        pending={pending}
        onSend={(reason) => act(() => disputeMatch(matchId, reason), t.matches.disputedToast)}
        note={t.matches.lateDisputeNote}
      />
    </div>
  );
}

export function PlayerMatchActions({
  matchId,
  role,
  match,
  me,
  opponent,
  today,
}: {
  matchId: string;
  role: "submitter" | "opponent";
  match: MatchFields;
  me: Side;
  opponent: Side;
  today: string;
}) {
  const { t } = useT();
  const { pending, act } = usePlayerAction();
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  useLayoutEffect(
    () => () => {
      setDisputeOpen(false);
      setCancelOpen(false);
      setEditOpen(false);
    },
    [],
  );


  if (role === "opponent") {
    return (
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <Button className="h-12 text-base" disabled={pending} onClick={() => act(() => confirmMatch(matchId), t.matches.confirmedToast)}>
            {pending ? <ButtonLoading /> : t.matches.confirm}
          </Button>
          <Button variant="outline" className="h-12 text-base" disabled={pending} onClick={() => setDisputeOpen(true)}>
            {t.matches.dispute}
          </Button>
        </div>
        <DisputeDialog
          open={disputeOpen}
          onOpenChange={setDisputeOpen}
          pending={pending}
          onSend={(reason) => act(() => disputeMatch(matchId, reason), t.matches.disputedToast)}
        />
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Button variant="outline" className="h-11" disabled={pending} onClick={() => setEditOpen(true)}>
          {t.matches.edit}
        </Button>
        <Button variant="outline" className="h-11 text-destructive" disabled={pending} onClick={() => setCancelOpen(true)}>
          {t.matches.cancelMatch}
        </Button>
      </div>
      <Dialog open={cancelOpen} onOpenChange={setCancelOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.matches.cancelConfirm}</DialogTitle>
          </DialogHeader>
          <DialogFooter className="gap-2">
            <Button variant="outline" onClick={() => setCancelOpen(false)}>
              {t.common.back}
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                setCancelOpen(false);
                act(() => cancelMatch(matchId), t.matches.cancelledToast);
              }}
            >
              {t.matches.cancelMatch}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      {editOpen && (
        <EditDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          match={match}
          a={me}
          b={opponent}
          today={today}
          onSave={async (v) => {
            if (!v.score) return null;
            const r = await editMatch(matchId, {
              bestOf: v.bestOf,
              setsMe: v.score[0],
              setsOpp: v.score[1],
              games: gamesFrom(v),
              playedOn: v.playedOn,
            });
            if (!r.ok) return errorText(t, r.error);
            toast.success(t.admin.saved);
            return null;
          }}
        />
      )}
    </div>
  );
}

export function AdminMatchActions({
  matchId,
  status,
  own,
  hasMergedPlayer = false,
  match,
  a,
  b,
  today,
}: {
  matchId: string;
  status: string;
  own: boolean;
  hasMergedPlayer?: boolean;
  match: MatchFields;
  a: Side;
  b: Side;
  today: string;
}) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editOpen, setEditOpen] = useState(false);
  useLayoutEffect(() => () => setEditOpen(false), []);
  const go = (kind: Parameters<typeof adminMatchTransition>[1]) =>
    start(async () => {
      let r: Awaited<ReturnType<typeof adminMatchTransition>>;
      try {
        r = await adminMatchTransition(matchId, kind);
      } catch {
        toast.error(t.common.error);
        router.refresh();
        return;
      }
      if (r.ok) return void toast.success(t.admin.saved);
      toast.error(errorText(t, r.error));
      router.refresh();
    });

  const buttons: [string, () => void, ("default" | "outline" | "destructive")?][] = [];
  if (status === "pending") {
    if (!hasMergedPlayer) buttons.push([t.admin.forceConfirm, () => go("force_confirm")]);
    buttons.push([t.admin.void, () => go("void"), "destructive"]);
  }
  if (status === "disputed") {
    if (!hasMergedPlayer) buttons.push([t.admin.resolveConfirm, () => go("resolve_confirm")]);
    buttons.push([t.admin.resolveVoid, () => go("resolve_void"), "destructive"]);
  }
  if (status === "confirmed") buttons.push([t.admin.void, () => go("void"), "destructive"]);
  if (status === "voided" && !hasMergedPlayer) buttons.push([t.admin.unvoid, () => go("unvoid")]);
  if (status !== "cancelled") buttons.push([t.matches.edit, () => setEditOpen(true), "outline"]);

  return (
    <section className="space-y-2 rounded-xl border border-dashed p-3">
      <p className="text-sm font-semibold">
        {t.admin.title}
        {own && <span className="ms-2 rounded bg-chart-4/30 px-1.5 py-0.5 text-xs font-normal">{t.admin.ownMatch}</span>}
      </p>
      <div className="flex flex-wrap gap-2">
        {buttons.map(([label, onClick, variant]) => (
          <Button key={label} size="sm" variant={variant ?? "default"} disabled={pending} onClick={onClick}>
            {label}
          </Button>
        ))}
      </div>
      {editOpen && (
        <EditDialog
          open={editOpen}
          onOpenChange={setEditOpen}
          match={match}
          a={a}
          b={b}
          today={today}
          minDate="2000-01-01"
          onSave={async (v) => {
            if (!v.score) return null;
            const r = await adminEditMatch(matchId, {
              bestOf: v.bestOf,
              setsA: v.score[0],
              setsB: v.score[1],
              games: gamesFrom(v),
              playedOn: v.playedOn,
            });
            if (!r.ok) return errorText(t, r.error);
            toast.success(t.admin.saved);
            return null;
          }}
        />
      )}
    </section>
  );
}

/** Points the player to the next match awaiting their confirmation after acting (or subtly while still pending). */
export function NextPendingMatch({
  next,
  remaining,
  handled,
}: {
  next: { id: string; winnerName: string; loserName: string; setsWinner: number; setsLoser: number };
  remaining: number;
  handled: boolean;
}) {
  const { t } = useT();
  if (!handled) {
    return (
      <AppLink
        href="/matches"
        className="flex items-center justify-center gap-1 text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground"
      >
        {t.matches.moreToConfirm(remaining)}
        <span aria-hidden className="rtl:rotate-180">→</span>
      </AppLink>
    );
  }
  return (
    <div className="space-y-2">
      <Button asChild className="h-12 w-full text-base">
        <AppLink href={`/matches/${next.id}`} replace onClick={markReplaceNav}>
          {t.matches.nextToConfirm(remaining)}
          <span aria-hidden className="rtl:rotate-180">→</span>
        </AppLink>
      </Button>
      <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted-foreground">
        <span className="truncate font-medium text-foreground">{next.winnerName}</span>
        <Score winner={next.setsWinner} loser={next.setsLoser} className="font-semibold text-foreground" />
        <span className="truncate">{next.loserName}</span>
      </p>
      {remaining > 1 && (
        <Button asChild variant="outline" className="h-10 w-full">
          <AppLink href="/matches">{t.matches.viewAllPending(remaining)}</AppLink>
        </Button>
      )}
    </div>
  );
}
