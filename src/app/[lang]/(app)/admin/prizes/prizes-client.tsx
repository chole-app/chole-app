"use client";

import { Gift, ImagePlus, Pencil, Plus, Trash2, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { Num } from "@/components/num";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { pointsFor, type PrizeItem } from "@/lib/competition";
import { isIsoMonth } from "@/lib/dates";
import { cn } from "@/lib/utils";
import {
  adminArchivePrize,
  adminCommitPrizeImage,
  adminCreatePrize,
  adminHandleRedemption,
  adminRemovePrizeImage,
  adminSetCompetitionFirstMonth,
  adminSetCompetitionStaff,
  adminSetCompetitionVisible,
  adminSetPrizePausedForMonth,
  adminSignPrizeImageUpload,
  adminUpdatePrize,
  type PrizeInput,
} from "@/server/actions/competition";
import { runAction } from "@/lib/action-client";
import { errorText } from "@/lib/error-text";
import type { ActionResult } from "@/server/auth";

/** Runs an action with a pending flag and a toast; resolves to whether it worked. */
function useSave() {
  const { t } = useT();
  const router = useRouter();
  const [pending, start] = useTransition();
  const save = (action: () => Promise<ActionResult<unknown>>, done: string = t.admin.saved, onOk?: () => void) =>
    start(async () => {
      const r = await runAction(action);
      if (!r) return;
      if (!r.ok) return void toast.error(errorText(t, r.error));
      toast.success(done);
      router.refresh();
      onOk?.();
    });
  return { t, router, pending, save };
}

export function VisibleSwitch({ visible }: { visible: boolean }) {
  const { t, pending, save } = useSave();
  return (
    <Switch
      checked={visible}
      disabled={pending}
      onCheckedChange={(on) => save(() => adminSetCompetitionVisible(on))}
      aria-label={t.competition.admin.visible}
    />
  );
}

export function FirstMonthForm({ month }: { month: string }) {
  const { t, pending, save } = useSave();
  const [value, setValue] = useState(month);
  const a = t.competition.admin;
  return (
    <form
      noValidate
      className="flex items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!isIsoMonth(value)) return void toast.error(a.invalidMonth);
        save(() => adminSetCompetitionFirstMonth(value));
      }}
    >
      {/* Browsers without a month picker show a text field: YYYY-MM. */}
      <Input type="month" dir="ltr" value={value} placeholder="2027-01" onChange={(e) => setValue(e.target.value)} aria-label={a.firstMonth} className="w-40" />
      <Button type="submit" disabled={pending || value === month}>
        {t.common.save}
      </Button>
    </form>
  );
}

interface Option {
  id: string;
  name: string;
}

export function StaffForm({ staff, others }: { staff: Option[]; others: Option[] }) {
  const { t, pending, save } = useSave();
  const a = t.competition.admin;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {staff.length === 0 && <span className="text-sm text-muted-foreground">{a.staffNone}</span>}
      {staff.map((p) => (
        <span key={p.id} className="inline-flex items-center gap-1 rounded-full bg-secondary ps-3 pe-1 text-sm">
          {p.name}
          <button
            type="button"
            disabled={pending}
            onClick={() => save(() => adminSetCompetitionStaff(p.id, false))}
            aria-label={a.staffRemove(p.name)}
            className="flex size-8 items-center justify-center rounded-full hover:bg-muted disabled:opacity-50"
          >
            <X className="size-4" aria-hidden />
          </button>
        </span>
      ))}
      <Select value="" disabled={pending} onValueChange={(id) => id && save(() => adminSetCompetitionStaff(id, true))}>
        <SelectTrigger aria-label={a.staffAdd} className="w-44">
          <SelectValue placeholder={a.staffAdd} />
        </SelectTrigger>
        <SelectContent>
          {others.map((p) => (
            <SelectItem key={p.id} value={p.id}>
              {p.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export interface AdminRedemptionRow {
  id: string;
  playerName: string;
  prizeName: string;
  pointsCost: number;
  costIls: number;
  status: "pending" | "delivered" | "cancelled";
  dateLabel: string;
}

/**
 * The message about a redeemed prize links to ?show=redemptions: go straight to the list. A query and not a
 * #hash, because a hash wouldn't reload the page for an admin who already has it open.
 */
export function ScrollToRedemptions() {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("show") === "redemptions") ref.current?.parentElement?.scrollIntoView();
  }, []);
  return <span ref={ref} hidden />;
}

export function RedemptionsList({ rows }: { rows: AdminRedemptionRow[] }) {
  const { t, pending, save } = useSave();
  const [confirmCancel, setConfirmCancel] = useState<AdminRedemptionRow | null>(null);
  const c = t.competition;
  const a = c.admin;

  if (rows.length === 0) {
    return <p className="px-3 py-3 text-sm text-muted-foreground">{a.redemptionsEmpty}</p>;
  }

  return (
    <>
      <ul className="divide-y">
        {rows.map((r) => (
          <li
            key={r.id}
            className={cn("flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-sm", r.status === "pending" && "bg-accent/5")}
          >
            <div className="min-w-0">
              <p className="font-medium">
                {r.playerName} · {r.prizeName}
              </p>
              <p className="text-xs text-muted-foreground">
                {r.dateLabel} · {c.store.pointsCost(r.pointsCost)} · <Num>{`₪${r.costIls}`}</Num>
              </p>
            </div>
            {r.status === "pending" ? (
              <div className="flex items-center gap-1.5">
                <Button
                  size="sm"
                  disabled={pending}
                  onClick={() => save(() => adminHandleRedemption(r.id, "delivered"), a.deliveredDone)}
                >
                  {a.deliver}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setConfirmCancel(r)}
                >
                  {a.cancelRefund}
                </Button>
              </div>
            ) : (
              <span
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-medium",
                  r.status === "delivered" ? "bg-win/15 text-win" : "bg-secondary text-muted-foreground",
                )}
              >
                {c.redemptions[r.status]}
              </span>
            )}
          </li>
        ))}
      </ul>

      <Dialog open={!!confirmCancel} onOpenChange={(o) => !o && !pending && setConfirmCancel(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{a.cancelConfirmTitle}</DialogTitle>
            <DialogDescription>
              {confirmCancel ? a.cancelConfirmBody(confirmCancel.playerName, confirmCancel.prizeName, confirmCancel.pointsCost) : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={pending} onClick={() => setConfirmCancel(null)}>
              {a.keepRedemption}
            </Button>
            <Button
              variant="destructive"
              disabled={pending}
              onClick={() =>
                confirmCancel &&
                save(() => adminHandleRedemption(confirmCancel.id, "cancelled"), a.cancelledDone, () => setConfirmCancel(null))
              }
            >
              {a.cancelRefund}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Downscales an image file to at most 600×600 WebP in the browser before upload. */
async function resizeToWebp(file: File): Promise<{ blob: Blob; previewUrl: string }> {
  const bitmap = await createImageBitmap(file);
  try {
    const max = 600;
    const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no canvas");
    ctx.drawImage(bitmap, 0, 0, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/webp", 0.85));
    if (!blob) throw new Error("webp failed");
    return { blob, previewUrl: URL.createObjectURL(blob) };
  } finally {
    bitmap.close();
  }
}

export function PrizeCatalog({
  prizes,
  currentMonth,
  monthlyUsed,
  ilsPerPoint,
}: {
  prizes: PrizeItem[];
  currentMonth: string;
  monthlyUsed: Record<string, number>;
  ilsPerPoint: number;
}) {
  const { t, locale } = useT();
  const router = useRouter();
  const [editing, setEditing] = useState<PrizeItem | "new" | null>(null);
  const [pending, start] = useTransition();
  const c = t.competition;
  const a = c.admin;

  const toggleActive = (prize: PrizeItem, active: boolean) => {
    start(async () => {
      const r = await runAction(() => adminSetPrizePausedForMonth(prize.id, active));
      if (!r) return;
      if (!r.ok) return void toast.error(errorText(t, r.error));
      toast.success(t.admin.saved);
      router.refresh();
    });
  };

  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-muted-foreground">{a.catalogHeading}</h2>
        <Button size="sm" onClick={() => setEditing("new")}>
          <Plus className="me-1 size-4" aria-hidden />
          {a.addPrize}
        </Button>
      </div>

      <div className="divide-y rounded-xl border bg-card">
        {prizes.map((p) => {
          const activeThisMonth = p.pausedMonth !== currentMonth;
          const used = monthlyUsed[p.id] ?? 0;
          const name = locale === "he" ? p.nameHe : p.nameEn;
          return (
            <div key={p.id} className={cn("flex flex-wrap items-center gap-3 px-3 py-2.5", !activeThisMonth && "opacity-65")}>
              {p.imageUrl ? (
                <img src={p.imageUrl} alt={name} className="size-11 shrink-0 rounded-lg border object-cover" />
              ) : (
                <div className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-secondary text-accent">
                  <Gift className="size-5" aria-hidden />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{name}</p>
                <p className="text-xs text-muted-foreground">
                  {c.store.pointsCost(p.pointsCost)} · <Num>{`₪${p.costIls}`}</Num> · {a.usedThisMonth(used, p.monthlyLimit)}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <label className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <span>{a.activeThisMonth}</span>
                  <Switch
                    checked={activeThisMonth}
                    disabled={pending}
                    onCheckedChange={(on) => toggleActive(p, on)}
                    aria-label={`${a.activeThisMonth}: ${name}`}
                  />
                </label>
                <Button variant="outline" size="icon" onClick={() => setEditing(p)} aria-label={a.editPrize}>
                  <Pencil className="size-4" />
                </Button>
              </div>
            </div>
          );
        })}
      </div>

      {editing !== null && (
        <PrizeDialog
          prize={editing === "new" ? null : editing}
          ilsPerPoint={ilsPerPoint}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}

function PrizeDialog({ prize, ilsPerPoint, onClose }: { prize: PrizeItem | null; ilsPerPoint: number; onClose: () => void }) {
  const { t } = useT();
  const router = useRouter();
  const a = t.competition.admin;
  const f = a.form;

  const [nameEn, setNameEn] = useState(prize?.nameEn ?? "");
  const [nameHe, setNameHe] = useState(prize?.nameHe ?? "");
  const [descriptionEn, setDescriptionEn] = useState(prize?.descriptionEn ?? "");
  const [descriptionHe, setDescriptionHe] = useState(prize?.descriptionHe ?? "");
  const [costIls, setCostIls] = useState(String(prize?.costIls ?? 10));
  const [monthlyLimit, setMonthlyLimit] = useState(prize?.monthlyLimit !== null && prize?.monthlyLimit !== undefined ? String(prize.monthlyLimit) : "");
  const [perUserMonthLimit, setPerUserMonthLimit] = useState(String(prize?.perUserMonthLimit ?? ""));
  const [perUserYearLimit, setPerUserYearLimit] = useState(prize?.perUserYearLimit !== null && prize?.perUserYearLimit !== undefined ? String(prize.perUserYearLimit) : "");
  const [perUserLifetimeLimit, setPerUserLifetimeLimit] = useState(
    prize?.perUserLifetimeLimit !== null && prize?.perUserLifetimeLimit !== undefined ? String(prize.perUserLifetimeLimit) : "",
  );
  const [sortOrder, setSortOrder] = useState(String(prize?.sortOrder ?? 100));

  const [pendingBlob, setPendingBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(prize?.imageUrl ?? null);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [pending, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const { blob, previewUrl: url } = await resizeToWebp(file);
      setPendingBlob(blob);
      setPreviewUrl(url);
      setRemoveExistingImage(false);
    } catch {
      toast.error(f.invalidImage);
    }
  };

  const toIntOrNull = (s: string) => {
    const trimmed = s.trim();
    if (!trimmed) return null;
    const n = Number(trimmed);
    return Number.isInteger(n) ? n : NaN;
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    const input: PrizeInput = {
      nameEn: nameEn.trim(),
      nameHe: nameHe.trim(),
      descriptionEn: descriptionEn.trim(),
      descriptionHe: descriptionHe.trim(),
      costIls: Number(costIls),
      monthlyLimit: toIntOrNull(monthlyLimit),
      perUserMonthLimit: toIntOrNull(perUserMonthLimit),
      perUserYearLimit: toIntOrNull(perUserYearLimit),
      perUserLifetimeLimit: toIntOrNull(perUserLifetimeLimit),
      sortOrder: Number(sortOrder) || 0,
    };

    start(async () => {
      let id = prize?.id;
      if (id) {
        const res = await runAction(() => adminUpdatePrize(id as string, input));
        if (!res) return;
        if (!res.ok) return void toast.error(errorText(t, res.error));
      } else {
        const res = await runAction(() => adminCreatePrize(input));
        if (!res) return;
        if (!res.ok) return void toast.error(errorText(t, res.error));
        id = res.data.id;
      }

      if (pendingBlob && id) {
        const targetId = id;
        const sign = await runAction(() => adminSignPrizeImageUpload(targetId));
        if (!sign) return;
        if (!sign.ok) {
          toast.error(errorText(t, sign.error));
          router.refresh();
          return;
        }
        const put = await fetch(sign.data.uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": "image/webp" },
          body: pendingBlob,
        });
        if (!put.ok) {
          toast.error(t.competition.errors.uploadMissing);
          router.refresh();
          return;
        }
        const commit = await runAction(() => adminCommitPrizeImage(targetId));
        if (!commit) return;
        if (!commit.ok) {
          toast.error(errorText(t, commit.error));
          router.refresh();
          return;
        }
      } else if (removeExistingImage && id && prize?.imagePath) {
        const targetId = id;
        const rem = await runAction(() => adminRemovePrizeImage(targetId));
        if (!rem) return;
        if (!rem.ok) {
          toast.error(errorText(t, rem.error));
          router.refresh();
          return;
        }
      }

      toast.success(prize ? f.updated : f.created);
      router.refresh();
      onClose();
    });
  };

  const handleArchive = () => {
    if (!prize) return;
    start(async () => {
      const res = await runAction(() => adminArchivePrize(prize.id, true));
      if (!res) return;
      if (!res.ok) return void toast.error(errorText(t, res.error));
      toast.success(f.archived);
      router.refresh();
      onClose();
    });
  };

  return (
    <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{prize ? a.editPrize : a.addPrize}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSave} className="space-y-3 text-sm">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-medium">{f.nameEn}</span>
              <Input required value={nameEn} onChange={(e) => setNameEn(e.target.value)} dir="ltr" />
            </label>
            <label className="space-y-1">
              <span className="font-medium">{f.nameHe}</span>
              <Input required value={nameHe} onChange={(e) => setNameHe(e.target.value)} dir="rtl" />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-medium">{f.descEn}</span>
              <Input value={descriptionEn} onChange={(e) => setDescriptionEn(e.target.value)} dir="ltr" />
            </label>
            <label className="space-y-1">
              <span className="font-medium">{f.descHe}</span>
              <Input value={descriptionHe} onChange={(e) => setDescriptionHe(e.target.value)} dir="rtl" />
            </label>
          </div>

          <label className="block space-y-1">
            <span className="font-medium">{f.costIls}</span>
            <Input type="number" min={1} max={100000} required value={costIls} onChange={(e) => setCostIls(e.target.value)} dir="ltr" />
            <span className="block text-xs text-muted-foreground">{Number(costIls) >= 1 ? f.pointsFromIls(pointsFor(Number(costIls), ilsPerPoint)) : null}</span>
          </label>

          <div className="grid items-end gap-3 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="font-medium">{f.monthlyLimit}</span>
              <Input type="number" min={0} max={10000} value={monthlyLimit} onChange={(e) => setMonthlyLimit(e.target.value)} dir="ltr" />
            </label>
            <label className="space-y-1">
              <span className="font-medium">{f.perUserMonthLimit}</span>
              <Input type="number" min={1} max={1000} value={perUserMonthLimit} onChange={(e) => setPerUserMonthLimit(e.target.value)} dir="ltr" />
            </label>
            <label className="space-y-1">
              <span className="font-medium">{f.perUserYearLimit}</span>
              <Input type="number" min={1} max={1000} value={perUserYearLimit} onChange={(e) => setPerUserYearLimit(e.target.value)} dir="ltr" />
            </label>
            <label className="space-y-1">
              <span className="font-medium">{f.perUserLifetimeLimit}</span>
              <Input type="number" min={1} max={1000} value={perUserLifetimeLimit} onChange={(e) => setPerUserLifetimeLimit(e.target.value)} dir="ltr" />
            </label>
            <label className="space-y-1">
              <span className="font-medium">{f.sortOrder}</span>
              <Input type="number" min={-10000} max={10000} value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} dir="ltr" />
            </label>
          </div>

          <div className="space-y-1.5">
            <span className="block font-medium">{f.image}</span>
            <div className="flex flex-wrap items-center gap-3">
              {previewUrl && (
                <img src={previewUrl} alt="" className="size-14 rounded-lg border object-cover" />
              )}
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => void onFile(e.target.files?.[0])}
              />
              <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => fileRef.current?.click()}>
                <ImagePlus className="me-1.5 size-4" aria-hidden />
                {f.uploadImage}
              </Button>
              {previewUrl && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={pending}
                  onClick={() => {
                    setPendingBlob(null);
                    setPreviewUrl(null);
                    setRemoveExistingImage(true);
                    if (fileRef.current) fileRef.current.value = "";
                  }}
                >
                  <Trash2 className="me-1 size-4" aria-hidden />
                  {f.removeImage}
                </Button>
              )}
            </div>
          </div>

          {prize && (
            <div className="border-t pt-2">
              {confirmArchive ? (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-destructive/10 p-2.5">
                  <span className="text-xs text-destructive">{f.archiveConfirm}</span>
                  <div className="flex gap-1.5">
                    <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setConfirmArchive(false)}>
                      {t.common.cancel}
                    </Button>
                    <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={handleArchive}>
                      {f.archive}
                    </Button>
                  </div>
                </div>
              ) : (
                <Button type="button" variant="ghost" size="sm" className="text-destructive" disabled={pending} onClick={() => setConfirmArchive(true)}>
                  {f.archive}
                </Button>
              )}
            </div>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" disabled={pending} onClick={onClose}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={pending}>
              {t.common.save}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
