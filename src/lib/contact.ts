// Email and phone normalization shared by server actions and the import (PLAN.md §4, §7).

export const normalizeEmail = (raw: string) => raw.trim().toLowerCase();

export const isEmail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);

/**
 * To E.164. Israeli local numbers ("050-123-4567", "0501234567") become "+972501234567".
 * Returns null if the result isn't a plausible E.164 number, or is an Israeli landline.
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
  // Israel: mobiles only (05X + 7 digits). The number is for WhatsApp, so landlines and VoIP are refused.
  if (digits.startsWith("+972") && !/^\+9725\d{8}$/.test(digits)) return null;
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

/** RFC 4180 CSV with UTF-8 BOM for Excel and leading-apostrophe neutralization for formula prefixes. */
export function toCsv(rows: readonly (readonly string[])[]): string {
  const cell = (raw: string) => {
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return "\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n");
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
  if (d.startsWith("9725") && d.length >= 12) d = d.slice(4);
  else if (d.startsWith("05") && d.length >= 10) d = d.slice(2);
  d = d.slice(0, REST_DIGITS);
  if (!d) return "";
  return MOBILE_PREFIX + (d.length > 1 ? `${d[0]}-${d.slice(1)}` : d);
}

// ------------------------------------------------------------------ email domain typo hint

/** Domains players actually use, most likely first (a tie goes to the earlier one). */
const COMMON_DOMAINS = ["gmail.com", "walla.co.il", "hotmail.com", "yahoo.com", "outlook.com", "icloud.com", "live.com"];
/** Real domains near a common one: never "correct" these. */
const KNOWN_DOMAINS = new Set([
  ...COMMON_DOMAINS,
  "mail.com", "gmx.com", "gmx.net", "aol.com", "me.com", "mac.com", "msn.com", "ymail.com",
  "walla.com", "yahoo.co.il", "hotmail.co.il", "live.co.il", "zahav.net.il", "bezeqint.net", "googlemail.com",
]);

/** Edit distance with adjacent swaps ("gmial" -> "gmail" is 1). */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/**
 * "name@ail.com" -> "name@gmail.com", or null when the domain looks fine.
 * For the login form: a mistyped domain means the code never arrives.
 */
export function suggestEmailFix(raw: string): string | null {
  const email = normalizeEmail(raw);
  const at = email.lastIndexOf("@");
  if (at < 1) return null;
  const domain = email.slice(at + 1);
  if (!domain || KNOWN_DOMAINS.has(domain)) return null;
  let best: string | null = null;
  let bestD = 3; // suggest at distance 1 or 2 only
  for (const c of COMMON_DOMAINS) {
    const dd = distance(domain, c);
    if (dd < bestD) [best, bestD] = [c, dd];
  }
  return best ? `${email.slice(0, at)}@${best}` : null;
}
