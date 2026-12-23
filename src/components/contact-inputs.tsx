"use client";

import { useState } from "react";
import {
  formatPhoneLocal,
  fromMobileRest,
  isMobileOrEmpty,
  MOBILE_PREFIX,
  mobileRest,
  isEmail,
  normalizeEmail,
  normalizePhone,
} from "@/lib/contact";
import { cn } from "@/lib/utils";
import { useT } from "./i18n-provider";
import { Input } from "./ui/input";

/**
 * Phone field for Israeli mobiles: a fixed "05" that can't be edited, then the remaining 8 digits
 * ("4-6336735"). The value passed in and out is the whole number ("054-6336735", or "" when empty).
 * A number from abroad gets a plain field instead, so it
 * can still be seen and changed; once cleared, the field goes back to "05".
 * Checked when the field loses focus; the server validates again.
 */
export function PhoneInput({
  id,
  name,
  value,
  onChange,
  required,
  className,
}: {
  id: string;
  name?: string;
  value: string;
  onChange: (v: string) => void;
  /** For screen readers only; the server enforces it, with a message in the app's language. */
  required?: boolean;
  className?: string;
}) {
  const { t } = useT();
  const [error, setError] = useState(false);
  const [otherMode, setOtherMode] = useState(() => Boolean(value.trim()) && !isMobileOrEmpty(value));
  const mobile = !otherMode && isMobileOrEmpty(value);
  const check = () => setError(!!value.trim() && !normalizePhone(value));
  // The fixed "05" must use the same text size as the digits after it (including md:).
  const textSize = className?.includes("text-base") ? "text-base md:text-base" : "text-base md:text-sm";

  return (
    <>
      <div dir="ltr" className="relative">
        {mobile && (
          <span
            aria-hidden
            className={cn("pointer-events-none absolute inset-y-0 left-0 flex items-center ps-2.5 tabular-nums", textSize)}
          >
            {MOBILE_PREFIX}
          </span>
        )}
        <Input
          id={id}
          type="tel"
          aria-required={required}
          inputMode={mobile ? "numeric" : "tel"}
          autoComplete={mobile ? "tel-national" : "tel"}
          placeholder={mobile ? "0-1234567" : "+1 415 555 2671"}
          value={mobile ? mobileRest(value) : value}
          aria-invalid={error || undefined}
          className={cn(mobile && "ps-[calc(0.625rem+2ch)] tabular-nums", textSize, className)}
          onPaste={(e) => {
            if (!mobile) return;
            const pasted = e.clipboardData.getData("text").trim();
            if (pasted && !isMobileOrEmpty(pasted)) {
              e.preventDefault();
              setError(false);
              setOtherMode(true);
              onChange(pasted);
            }
          }}
          onChange={(e) => {
            setError(false);
            if (mobile) {
              if (e.target.value.includes("+")) {
                setOtherMode(true);
                onChange(e.target.value);
              } else {
                onChange(fromMobileRest(e.target.value));
              }
            } else {
              onChange(e.target.value);
            }
          }}
          onBlur={check}
        />
      </div>
      <button
        type="button"
        className="text-xs text-muted-foreground underline underline-offset-2"
        onClick={() => {
          setError(false);
          if (mobile) {
            setOtherMode(true);
          } else {
            setOtherMode(false);
            if (!isMobileOrEmpty(value)) onChange("");
          }
        }}
      >
        {mobile ? t.welcome.otherPhone : t.welcome.ilMobile}
      </button>
      {name && <input type="hidden" name={name} value={value} />}
      {error && <p className="text-xs text-destructive">{t.welcome.invalidPhone}</p>}
    </>
  );
}

export const phoneForInput = formatPhoneLocal;

/** Email field with the email keyboard, no auto-capitalization, checked on blur. */
export function EmailInput({
  id,
  value,
  onChange,
  disabled,
  className,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { t } = useT();
  const [error, setError] = useState(false);
  return (
    <>
      <Input
        id={id}
        type="email"
        inputMode="email"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        dir="ltr"
        placeholder="name@example.com"
        value={value}
        disabled={disabled}
        aria-invalid={error || undefined}
        className={cn(error && "border-destructive", className)}
        onChange={(e) => {
          setError(false);
          onChange(e.target.value);
        }}
        onBlur={() =>
          setError(!!value.trim() && !isEmail(normalizeEmail(value)))
        }
      />
      {error && (
        <p className="text-xs text-destructive">{t.login.invalidEmail}</p>
      )}
    </>
  );
}

/** True when both fields are empty or valid; used to block Save with a visible message. */
export const contactValid = (email: string, phone: string) =>
  (!email.trim() || isEmail(normalizeEmail(email))) &&
  (!phone.trim() || !!normalizePhone(phone));
