"use client";

import { useState, useTransition } from "react";
import { PhoneInput } from "@/components/contact-inputs";
import { useT } from "@/components/i18n-provider";
import { ButtonLoading } from "@/components/ping-pong-loader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { runAction } from "@/lib/action-client";
import { errorText } from "@/lib/error-text";
import { saveMyPhone } from "@/server/actions/profile";

/** Shown in place of what comes next (/hello's buttons, the match logger) until a phone is saved; the page then refreshes with it. */
export function PhoneForm({ reason = "hello" }: { reason?: "hello" | "log" }) {
  const { t } = useT();
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        setError(null);
        start(async () => {
          const r = await runAction(() => saveMyPhone(phone));
          if (!r) return;
          if (!r.ok) setError(errorText(t, r.error));
        });
      }}
    >
      <p>{reason === "log" ? t.log.phoneNeeded : t.hello.phoneNeeded}</p>
      <div className="space-y-2">
        <Label htmlFor="phone">{t.welcome.phone}</Label>
        <PhoneInput id="phone" value={phone} onChange={setPhone} required className="h-12 text-base" />
        <p className="text-xs text-muted-foreground">{t.welcome.phoneHint}</p>
      </div>
      {error && <p className="text-sm text-destructive">{error}</p>}
      <Button type="submit" className="h-12 w-full text-base" disabled={pending}>
        {pending ? <ButtonLoading /> : t.hello.continue}
      </Button>
    </form>
  );
}
