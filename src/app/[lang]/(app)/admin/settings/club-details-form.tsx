"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { runAction } from "@/lib/action-client";
import { CLUB_DETAIL_KEYS, CLUB_DETAIL_MAX, type ClubDetails } from "@/lib/club-details";
import { errorText } from "@/lib/error-text";
import { adminSetClubDetails } from "@/server/actions/admin";

const DIR: Partial<Record<keyof ClubDetails, "ltr" | "rtl">> = { business_name_he: "rtl", address_he: "rtl" };

export function ClubDetailsForm({ details }: { details: ClubDetails }) {
  const { t } = useT();
  const [values, setValues] = useState(details);
  const [pending, start] = useTransition();
  const c = t.admin.clubDetails;
  const changed = CLUB_DETAIL_KEYS.some((k) => values[k].trim() !== details[k]);
  return (
    <form
      noValidate
      className="space-y-3 rounded-xl border bg-card px-3 py-3"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await runAction(() => adminSetClubDetails(values));
          if (!r) return;
          if (!r.ok) return void toast.error(errorText(t, r.error));
          toast.success(t.admin.saved);
        });
      }}
    >
      <p className="text-xs leading-snug text-muted-foreground">{c.hint}</p>
      {CLUB_DETAIL_KEYS.map((k) => (
        <label key={k} className="block space-y-1 text-sm">
          <span className="font-medium">{c.fields[k]}</span>
          <Input
            type={k === "email" ? "email" : k === "phone" ? "tel" : "text"}
            dir={DIR[k] ?? "ltr"}
            maxLength={CLUB_DETAIL_MAX}
            value={values[k]}
            onChange={(e) => setValues({ ...values, [k]: e.target.value })}
          />
          {k === "business_number" && <span className="block text-xs leading-snug text-muted-foreground">{c.numberHint}</span>}
        </label>
      ))}
      <Button type="submit" disabled={pending || !changed}>
        {t.common.save}
      </Button>
    </form>
  );
}
