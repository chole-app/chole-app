"use client";

import { Gift } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AppLink as Link } from "@/components/app-link";
import { useT } from "@/components/i18n-provider";
import { Num } from "@/components/num";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { runAction } from "@/lib/action-client";
import type { StorePrize } from "@/lib/competition";
import { errorText } from "@/lib/error-text";
import { cn } from "@/lib/utils";
import { redeemPrize } from "@/server/actions/competition";

export function PrizeStoreClient({ prizes, points }: { prizes: StorePrize[]; /** Pending ones included. */ points: number }) {
  const { t, locale } = useT();
  const router = useRouter();
  const [selected, setSelected] = useState<StorePrize | null>(null);
  const [pending, start] = useTransition();
  const c = t.competition;
  const s = c.store;

  const nameOf = (p: StorePrize) => (locale === "he" ? p.nameHe : p.nameEn);
  const descOf = (p: StorePrize) => (locale === "he" ? p.descriptionHe : p.descriptionEn);

  const handleConfirm = () => {
    if (!selected) return;
    const prize = selected;
    start(async () => {
      const res = await runAction(() => redeemPrize(prize.id));
      if (!res) return;
      if (!res.ok) {
        toast.error(errorText(t, res.error));
        return;
      }
      toast.success(s.redeemed);
      setSelected(null);
      router.refresh();
    });
  };

  if (prizes.length === 0) {
    return <p className="text-sm text-muted-foreground">{s.empty}</p>;
  }

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2">
        {prizes.map((p) => {
          const { ev } = p;
          const title = nameOf(p);
          const desc = descOf(p);
          const pct = p.pointsCost > 0 ? Math.min(100, Math.round((points / p.pointsCost) * 100)) : 0;

          return (
            <article key={p.id} className="flex flex-col overflow-hidden rounded-xl border bg-card">
              <div className="flex gap-3 p-3.5">
                {p.imageUrl ? (
                  <Dialog>
                    <DialogTrigger
                      aria-label={s.viewImage(title)}
                      className="size-16 shrink-0 cursor-zoom-in overflow-hidden rounded-lg border outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                    >
                      <img src={p.imageUrl} alt="" className="size-full object-cover" />
                    </DialogTrigger>
                    <DialogContent className="sm:max-w-xl" aria-describedby={undefined}>
                      <DialogHeader>
                        <DialogTitle className="pe-8">{title}</DialogTitle>
                      </DialogHeader>
                      <img src={p.imageUrl} alt={title} className="max-h-[calc(100dvh-7rem)] w-full rounded-lg object-contain" />
                    </DialogContent>
                  </Dialog>
                ) : (
                  <div className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-secondary text-accent">
                    <Gift className="size-7" aria-hidden />
                  </div>
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="leading-snug font-semibold">{title}</h3>
                    <span className="shrink-0 rounded-full bg-accent/15 px-2 py-0.5 text-xs font-semibold text-foreground tabular-nums">
                      {s.pointsCost(p.pointsCost)}
                    </span>
                  </div>
                  {desc && <p className="text-xs leading-snug text-muted-foreground">{desc}</p>}
                  <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
                    {ev.remainingStock !== null && (
                      <span>{s.leftThisMonth(ev.remainingStock)}</span>
                    )}
                    {p.perUserLifetimeLimit === 1 ? (
                      <span>{s.onceEver}</span>
                    ) : (
                      <>
                        {/* A yearly limit that is no higher already says it all. */}
                        {p.perUserMonthLimit !== null && (p.perUserYearLimit === null || p.perUserYearLimit > p.perUserMonthLimit) && (
                          <span>{s.onceMonth(p.perUserMonthLimit)}</span>
                        )}
                        {p.perUserYearLimit !== null && <span>{s.onceYear(p.perUserYearLimit)}</span>}
                      </>
                    )}
                  </div>
                </div>
              </div>

              <div className="mt-auto border-t bg-muted/20 px-3.5 py-2.5">
                {ev.available ? (
                  <Button className="w-full" size="sm" onClick={() => setSelected(p)}>
                    {s.redeem}
                  </Button>
                ) : ev.reason === "insufficient_points" ? (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs text-muted-foreground">
                      <span>{ev.pointsNeeded > 0 ? s.pointsToGo(ev.pointsNeeded) : s.pointsPending}</span>
                      <span className="tabular-nums">
                        <Num>{`${points}/${p.pointsCost}`}</Num>
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-secondary">
                      <div
                        className="h-full rounded-full bg-accent transition-all"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                ) : ev.reason === "logged_out" ? (
                  <p className="text-center text-xs text-muted-foreground">{s.loginToRedeem}</p>
                ) : (
                  <p
                    className={cn(
                      "text-center text-xs font-medium",
                      ev.reason === "lifetime_limit" || ev.reason === "year_limit" || ev.reason === "month_limit"
                        ? "text-win"
                        : "text-muted-foreground",
                    )}
                  >
                    {ev.reason ? s.status[ev.reason] : ""}
                  </p>
                )}
              </div>
            </article>
          );
        })}
      </div>

      <Dialog open={!!selected} onOpenChange={(o) => !o && !pending && setSelected(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{selected ? s.confirmTitle(nameOf(selected)) : ""}</DialogTitle>
            <DialogDescription>{selected ? s.confirmBody(selected.pointsCost) : ""}</DialogDescription>
            <p className="text-sm text-muted-foreground">
              {s.acceptTerms}{" "}
              <Link href="/prizes/terms" className="underline underline-offset-2">
                {c.terms}
              </Link>
            </p>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setSelected(null)}>
              {t.common.cancel}
            </Button>
            <Button disabled={pending} onClick={handleConfirm}>
              {s.confirmAction}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
