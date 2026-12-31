"use client";

import { useRouter } from "next/navigation";
import { useLayoutEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { startFireworks } from "@/components/ball-fireworks";
import { useT } from "@/components/i18n-provider";
import { ButtonLoading } from "@/components/ping-pong-loader";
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
import { isNextControlFlowError, reloadIfStaleAction } from "@/lib/action-client";
import { confirmMatch, confirmMatches, disputeMatch } from "@/server/actions/match";
import { errorText } from "./[id]/match-actions";

/** Action-required matches with inline Confirm / Dispute controls and a batch "Confirm all" button. */
export function PendingActions({
  items,
  canAct,
}: {
  items: { id: string; row: React.ReactNode }[];
  canAct: boolean;
}) {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [busy, setBusy] = useState<string | null>(null);
  const [disputeId, setDisputeId] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  useLayoutEffect(() => () => setDisputeId(null), []);

  const disabled = pending || busy !== null;

  const confirmOne = (id: string) => {
    setBusy(id);
    start(async () => {
      try {
        const r = await confirmMatch(id);
        if (r.ok) {
          toast.success(t.matches.confirmedToast);
          if (r.data.won) startFireworks();
          return;
        }
        toast.error(errorText(t, r.error));
        router.refresh();
      } catch (err) {
        if (isNextControlFlowError(err)) throw err;
        if (reloadIfStaleAction(err)) return;
        console.error(err);
        toast.error(t.common.error);
        router.refresh();
      } finally {
        setBusy(null);
      }
    });
  };

  const confirmAll = () => {
    const ids = items.map((item) => item.id);
    setBusy("all");
    start(async () => {
      try {
        const r = await confirmMatches(ids);
        if (r.ok) {
          toast.success(t.matches.confirmedManyToast(r.data.confirmed));
          if (r.data.won) startFireworks();
          return;
        }
        toast.error(errorText(t, r.error));
        router.refresh();
      } catch (err) {
        if (isNextControlFlowError(err)) throw err;
        if (reloadIfStaleAction(err)) return;
        console.error(err);
        toast.error(t.common.error);
        router.refresh();
      } finally {
        setBusy(null);
      }
    });
  };

  const disputeOne = () => {
    const id = disputeId;
    if (!id) return;
    const why = reason;
    setDisputeId(null);
    setBusy(id);
    start(async () => {
      try {
        const r = await disputeMatch(id, why);
        if (r.ok) {
          toast.success(t.matches.disputedToast);
          return;
        }
        toast.error(errorText(t, r.error));
        router.refresh();
      } catch (err) {
        if (isNextControlFlowError(err)) throw err;
        if (reloadIfStaleAction(err)) return;
        console.error(err);
        toast.error(t.common.error);
        router.refresh();
      } finally {
        setBusy(null);
      }
    });
  };

  return (
    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-destructive">
          {t.matches.actionRequired} ({items.length})
        </h2>
        {canAct && items.length >= 2 && (
          <Button size="sm" disabled={disabled} onClick={confirmAll}>
            {busy === "all" ? <ButtonLoading /> : t.matches.confirmAll(items.length)}
          </Button>
        )}
      </div>
      <div className="divide-y rounded-xl border border-destructive/30 bg-card">
        {items.map((item) => (
          <div key={item.id}>
            {item.row}
            {canAct && (
              <div className="grid grid-cols-2 gap-2 px-3 pb-3">
                <Button size="sm" className="h-10" disabled={disabled} onClick={() => confirmOne(item.id)}>
                  {busy === item.id ? <ButtonLoading /> : t.matches.confirm}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-10"
                  disabled={disabled}
                  onClick={() => {
                    setReason("");
                    setDisputeId(item.id);
                  }}
                >
                  {t.matches.dispute}
                </Button>
              </div>
            )}
          </div>
        ))}
      </div>
      <Dialog open={disputeId !== null} onOpenChange={(open) => !open && setDisputeId(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.matches.dispute}</DialogTitle>
            <DialogDescription>{t.matches.disputeReason}</DialogDescription>
          </DialogHeader>
          <Textarea value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} rows={3} />
          <DialogFooter>
            <Button variant="destructive" disabled={disabled} onClick={disputeOne}>
              {t.matches.sendDispute}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
