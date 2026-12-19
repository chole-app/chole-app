"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { adminSetProvisionalMatches } from "@/server/actions/admin";
import { errorText } from "../../matches/[id]/match-actions";

export function ProvisionalMatchesForm({ value }: { value: number }) {
  const { t } = useT();
  const router = useRouter();
  const [n, setN] = useState(String(value));
  const [pending, start] = useTransition();
  const parsed = Number(n);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= 20;
  return (
    <form
      className="flex items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (!valid) return void toast.error(t.admin.invalidNumber);
        start(async () => {
          const r = await adminSetProvisionalMatches(parsed);
          if (!r.ok) return void toast.error(errorText(t, r.error));
          toast.success(t.admin.saved);
          router.refresh();
        });
      }}
    >
      <Input
        type="number"
        inputMode="numeric"
        min={1}
        max={20}
        step={1}
        value={n}
        onChange={(e) => setN(e.target.value)}
        aria-label={t.admin.provisionalMatches}
        className="w-24 text-center"
      />
      <Button type="submit" disabled={pending || !valid || parsed === value}>
        {t.common.save}
      </Button>
    </form>
  );
}
