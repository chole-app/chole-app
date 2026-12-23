"use client";

import { useActionState, useState } from "react";
import { PhoneInput } from "@/components/contact-inputs";
import { useT } from "@/components/i18n-provider";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createProfile, type WelcomeState } from "@/server/actions/auth";
import { ButtonLoading } from "@/components/ping-pong-loader";

export function WelcomeForm({ next }: { next: string }) {
  const { t, locale } = useT();
  const [state, action, pending] = useActionState<WelcomeState, FormData>(
    createProfile,
    {},
  );
  const [nameEn, setNameEn] = useState("");
  const [nameHe, setNameHe] = useState("");
  const [phone, setPhone] = useState("");
  const err =
    state.error === "name_required"
      ? t.welcome.nameRequired
      : state.error === "phone_required"
        ? t.welcome.phoneRequired
        : state.error === "invalid_phone"
          ? t.welcome.invalidPhone
          : state.error === "deactivated"
            ? t.login.deactivated
            : state.error
              ? t.common.error
              : null;
  const nameFields = [
    <div key="en" className="space-y-2">
      <Label htmlFor="name_en">{t.welcome.nameEn}</Label>
      <Input
        id="name_en"
        name="name_en"
        dir="ltr"
        autoComplete="name"
        maxLength={60}
        value={nameEn}
        onChange={(e) => setNameEn(e.target.value)}
        className="h-12 text-base"
      />
    </div>,
    <div key="he" className="space-y-2">
      <Label htmlFor="name_he">{t.welcome.nameHe}</Label>
      <Input
        id="name_he"
        name="name_he"
        dir="rtl"
        maxLength={60}
        value={nameHe}
        onChange={(e) => setNameHe(e.target.value)}
        className="h-12 text-base"
      />
    </div>,
  ];
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="next" value={next} />
      {locale === "he" ? [...nameFields].reverse() : nameFields}
      <div className="space-y-2">
        <Label htmlFor="phone">{t.welcome.phone}</Label>
        <PhoneInput
          id="phone"
          value={phone}
          onChange={setPhone}
          required
          className="h-12 text-base"
        />
        <input
          type="hidden"
          name="phone"
          value={phone}
        />
        <p className="text-xs text-muted-foreground">{t.welcome.phoneHint}</p>
      </div>
      {err && <p className="text-sm text-destructive">{err}</p>}
      <Button
        type="submit"
        className="h-12 w-full text-base"
        disabled={pending}
      >
        {pending ? <ButtonLoading /> : t.welcome.submit}
      </Button>
      <Alert>
        <AlertDescription>{t.welcome.importedHistoryHint}</AlertDescription>
      </Alert>
    </form>
  );
}
