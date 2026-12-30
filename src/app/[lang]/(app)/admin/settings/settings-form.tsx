"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { runAction } from "@/lib/action-client";
import { errorText } from "@/lib/error-text";
import type { ActionResult } from "@/server/auth";

/** One number setting: whole, or with up to `decimals` digits after the point. `save` is a Server Action bound to its key. */
export function NumberSettingForm({
  save,
  value,
  min,
  max,
  decimals = 0,
  label,
}: {
  save: (n: number) => Promise<ActionResult>;
  value: number;
  min: number;
  max: number;
  decimals?: number;
  label: string;
}) {
  const { t } = useT();
  const [n, setN] = useState(String(value));
  const [prevValue, setPrevValue] = useState(value);
  if (value !== prevValue) {
    setPrevValue(value);
    setN(String(value));
  }
  const [pending, start] = useTransition();
  const parsed = Number(n);
  const valid = n.trim() !== "" && Number(parsed.toFixed(decimals)) === parsed && parsed >= min && parsed <= max;
  const invalid = (decimals ? t.admin.invalidDecimal : t.admin.invalidNumber)(min, max);
  return (
    <form
      noValidate
      className="flex shrink-0 items-center gap-1.5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return void toast.error(invalid);
        start(async () => {
          const r = await runAction(() => save(parsed));
          if (!r) return;
          if (!r.ok) {
            return void toast.error(r.error === "invalid_number" ? invalid : errorText(t, r.error));
          }
          toast.success(t.admin.saved);
        });
      }}
    >
      <Input
        type="number"
        inputMode={decimals ? "decimal" : "numeric"}
        min={min}
        max={max}
        step={10 ** -decimals}
        value={n}
        onChange={(e) => setN(e.target.value)}
        aria-label={label}
        className="w-20 text-center tabular-nums"
      />
      <Button type="submit" disabled={pending || !valid || parsed === value}>
        {t.common.save}
      </Button>
    </form>
  );
}
