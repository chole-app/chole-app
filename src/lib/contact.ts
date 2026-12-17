// Email and phone normalization shared by server actions and the import (PLAN.md §4, §7).

export const normalizeEmail = (raw: string) => raw.trim().toLowerCase();

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/**
 * To E.164. Israeli local numbers ("050-123-4567", "0501234567") become "+972501234567".
 * Returns null if the result isn't a plausible E.164 number.
 */
export function normalizePhone(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  let digits = trimmed.replace(/[^\d+]/g, "");
  if (digits.startsWith("00")) digits = `+${digits.slice(2)}`;
  if (digits.startsWith("+")) digits = `+${digits.slice(1).replace(/\+/g, "")}`;
  else if (digits.startsWith("972")) digits = `+${digits}`;
  else if (digits.startsWith("0")) digits = `+972${digits.slice(1)}`;
  else return null;
  if (!/^\+[1-9]\d{7,14}$/.test(digits)) return null;
  // Israel: mobile/VoIP 05X/07X + 7 digits, landline 02/03/04/08/09 + 7 digits.
  if (
    digits.startsWith("+972") &&
    !/^\+972(?:[57]\d{8}|[23489]\d{7})$/.test(digits)
  )
    return null;
  return digits;
}

/** "+972546336735" -> "054-6336735" for inputs and lists; other countries stay international. */
export function formatPhoneLocal(e164: string | null | undefined): string {
  if (!e164) return "";
  const m =
    e164.match(/^\+972(\d{2})(\d{7})$/) ?? e164.match(/^\+972(\d)(\d{7})$/);
  return m ? `0${m[1]}-${m[2]}` : e164;
}

/** Minimal CSV parser (quotes, escaped quotes, BOM) for the import roster CSV. */
export function parseCsv(text: string): Record<string, string>[] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field !== "" || row.length) {
    row.push(field);
    rows.push(row);
  }
  const [header, ...body] = rows.filter((r) => r.some((f) => f.trim() !== ""));
  return body.map((r) =>
    Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? "").trim()])),
  );
}

// ------------------------------------------------------------------ phone field with a fixed "05"

export const MOBILE_PREFIX = "05";
const REST_DIGITS = 8; // 05 + X + 7 digits

/** True for values the "05" field can show: empty, or an Israeli mobile number in any format. */
export const isMobileOrEmpty = (v: string) => {
  const d = v.replace(/\D/g, "");
  return d === "" || d.startsWith("05") || d.startsWith("9725");
};

/** The editable part after the fixed "05": "054-6336735" -> "4-6336735". */
export function mobileRest(value: string): string {
  let d = value.replace(/\D/g, "");
  if (d.startsWith("9725")) d = d.slice(4);
  else if (d.startsWith("05")) d = d.slice(2);
  d = d.slice(0, REST_DIGITS);
  return d.length > 1 ? `${d[0]}-${d.slice(1)}` : d;
}

/**
 * What was typed or pasted after the "05" -> the full value ("4-6336735" -> "054-6336735", "" -> "").
 * Pasting a whole number ("054…", "+97254…") works too: its own prefix is dropped.
 */
export function fromMobileRest(typed: string): string {
  let d = typed.replace(/\D/g, "");
  if (d.startsWith("9725")) d = d.slice(4);
  else if (d.startsWith("05") && d.length > REST_DIGITS) d = d.slice(2);
  d = d.slice(0, REST_DIGITS);
  if (!d) return "";
  return MOBILE_PREFIX + (d.length > 1 ? `${d[0]}-${d.slice(1)}` : d);
}
