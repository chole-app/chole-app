"use client";

import { X } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import type { DrawNo, Prize } from "@/lib/competition";
import { isIsoMonth } from "@/lib/dates";
import {
  adminDrawCompetition,
  adminSetCompetitionFirstMonth,
  adminSetCompetitionPrize,
  adminSetCompetitionStaff,
  adminSetCompetitionVisible,
} from "@/server/actions/competition";
import type { ActionResult } from "@/server/auth";
import { errorText } from "../../matches/[id]/match-actions";

/** Runs an action with a pending flag and a toast; resolves to whether it worked. */
function useSave() {
  const { t } = useT();
  const [pending, start] = useTransition();
  const save = (action: () => Promise<ActionResult>, done: string = t.admin.saved, onOk?: () => void) =>
    start(async () => {
      const r = await action();
      if (!r.ok) return void toast.error(errorText(t, r.error));
      toast.success(done);
      onOk?.();
    });
  return { t, pending, save };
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

export function DrawButton({ month, label }: { month: string; label: string }) {
  const { t, pending, save } = useSave();
  const [open, setOpen] = useState(false);
  const a = t.competition.admin;
  return (
    <>
      <Button onClick={() => setOpen(true)}>{a.run(label)}</Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{a.confirmTitle(label)}</DialogTitle>
            <DialogDescription>{a.confirmBody}</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button disabled={pending} onClick={() => save(() => adminDrawCompetition(month), a.drawn, () => setOpen(false))}>
              {a.run(label)}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function PrizeSelect({
  month,
  draw,
  prize,
  label,
  options,
}: {
  month: string;
  draw: DrawNo;
  prize: Prize;
  label: string;
  options: { value: Prize; label: string }[];
}) {
  const { pending, save } = useSave();
  return (
    <Select value={prize} disabled={pending} onValueChange={(v) => save(() => adminSetCompetitionPrize(month, draw, v as Prize))}>
      <SelectTrigger aria-label={label} className="w-60 max-w-full">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {options.map((o) => (
          <SelectItem key={o.value} value={o.value}>
            {o.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
