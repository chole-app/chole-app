"use client";

import { REGEXP_ONLY_DIGITS } from "input-otp";
import { ArrowRight } from "lucide-react";
import { useEffect, useState, useTransition } from "react";
import { useT } from "@/components/i18n-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { InputOTP, InputOTPGroup, InputOTPSlot } from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { isNextControlFlowError, reloadIfStaleAction } from "@/lib/action-client";
import { suggestEmailFix } from "@/lib/contact";
import { sendCode, signOut, verifyCode } from "@/server/actions/auth";
import { ButtonLoading } from "@/components/ping-pong-loader";

const COOLDOWN = 60;

export function LoginForm({
  next,
  initialError,
  signedInDeactivated = false,
}: {
  next: string;
  initialError?: string;
  signedInDeactivated?: boolean;
}) {
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [step, setStep] = useState<"email" | "code">("email");
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | undefined>(initialError);
  const [cooldown, setCooldown] = useState(0);
  const [pending, start] = useTransition();
  // A likely domain typo ("@ail.com"): shown on blur or on the first Send, which it then holds back.
  const [checked, setChecked] = useState(false);
  const [asTyped, setAsTyped] = useState<string | null>(null);
  const fix = suggestEmailFix(email);
  const showFix = checked && fix !== null && asTyped !== email;

  useEffect(() => {
    if (cooldown <= 0) return;
    const id = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  const message = (e?: string) =>
    e === "invalid_email"
      ? t.login.invalidEmail
      : e === "invalid_code"
        ? t.login.invalidCode
        : e === "rate_limited"
          ? t.login.rateLimited
          : e === "deactivated"
            ? t.login.deactivated
            : e
              ? t.common.error
              : null;

  const send = () =>
    start(async () => {
      setError(undefined);
      let r: Awaited<ReturnType<typeof sendCode>>;
      try {
        r = await sendCode(email);
      } catch (err) {
        if (isNextControlFlowError(err)) throw err;
        if (reloadIfStaleAction(err)) return;
        console.error(err);
        setError("unknown");
        return;
      }
      if (r.error && r.error !== "rate_limited") return setError(r.error);
      if (r.error) setError(r.error);
      setStep("code");
      setCode("");
      setCooldown(COOLDOWN);
    });

  const verify = (value: string) =>
    start(async () => {
      setError(undefined);
      let r: Awaited<ReturnType<typeof verifyCode>>;
      try {
        r = await verifyCode(email, value, next);
      } catch (err) {
        if (isNextControlFlowError(err)) throw err;
        if (reloadIfStaleAction(err)) return;
        console.error(err);
        setError("unknown");
        return;
      }
      if (r?.error) {
        setError(r.error);
        setCode("");
      }
    });

  if (step === "email") {
    return (
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (fix && asTyped !== email) return setChecked(true);
          send();
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="email">{t.login.email}</Label>
          <Input
            id="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            dir="ltr"
            required
            autoFocus
            value={email}
            onChange={(e) => {
              setEmail(e.target.value);
              setChecked(false);
            }}
            className="h-12 text-base"
          />
        </div>
        {showFix && (
          <div className="space-y-1 rounded-md border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
            <p>
              {t.login.didYouMean}{" "}
              <button
                type="button"
                dir="ltr"
                className="font-semibold underline underline-offset-2"
                onClick={() => {
                  setEmail(fix);
                  setChecked(false);
                }}
              >
                {fix}
              </button>
              ?
            </p>
            <button
              type="button"
              disabled={pending}
              className="text-muted-foreground underline underline-offset-2"
              onClick={() => {
                setAsTyped(email);
                send();
              }}
            >
              {t.login.useAsTyped}
            </button>
          </div>
        )}
        {message(error) && <p className="text-sm text-destructive">{message(error)}</p>}
        <Button type="submit" className="h-12 w-full text-base" disabled={pending || !email}>
          {pending ? <ButtonLoading /> : t.login.sendCode}
        </Button>
        {signedInDeactivated && (
          <Button
            type="button"
            variant="outline"
            className="h-11 w-full"
            disabled={pending}
            onClick={() =>
              start(async () => {
                try {
                  await signOut();
                } catch (err) {
                  if (isNextControlFlowError(err)) throw err;
                  if (reloadIfStaleAction(err)) return;
                  console.error(err);
                }
              })
            }
          >
            {t.login.logout}
          </Button>
        )}
      </form>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-sm text-muted-foreground">
        {t.login.codeSent("")}
        <span dir="ltr" className="font-medium text-foreground">
          {email}
        </span>
      </p>
      <div dir="ltr" className="flex justify-center">
        <InputOTP
          maxLength={6}
          pattern={REGEXP_ONLY_DIGITS}
          pasteTransformer={(pasted) => pasted.replace(/\D/g, "")}
          inputMode="numeric"
          autoComplete="one-time-code"
          autoFocus
          value={code}
          disabled={pending}
          onChange={setCode}
          onComplete={verify}
        >
          <InputOTPGroup>
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <InputOTPSlot key={i} index={i} className="size-12 text-xl" />
            ))}
          </InputOTPGroup>
        </InputOTP>
      </div>
      {message(error) && <p className="text-center text-sm text-destructive">{message(error)}</p>}
      <Button className="h-12 w-full text-base" disabled={pending || code.length !== 6} onClick={() => verify(code)}>
        {pending ? <ButtonLoading /> : t.login.verify}
      </Button>
      <div className="flex items-center justify-between text-sm">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setStep("email");
            setError(undefined);
          }}
        >
          <ArrowRight className="size-4 ltr:rotate-180" aria-hidden />
          {t.login.changeEmail}
        </Button>
        <Button variant="ghost" size="sm" disabled={pending || cooldown > 0} onClick={send}>
          {cooldown > 0 ? t.login.resendIn(cooldown) : t.login.resend}
        </Button>
      </div>
    </div>
  );
}
