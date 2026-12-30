import type { Locale } from "./i18n";

/** The club's business details (table club_details, Admin → Settings). Empty = not shown. */
export const CLUB_DETAIL_KEYS = [
  "business_name_he",
  "business_name_en",
  "business_number",
  "address_he",
  "address_en",
  "email",
  "phone",
] as const;
export type ClubDetails = Record<(typeof CLUB_DETAIL_KEYS)[number], string>;
export const CLUB_DETAIL_MAX = 200;

/** Who runs the app or the prizes, as the first line of the legal pages: `what` is e.g. "The app is run by". */
export function operatorLine(locale: Locale, what: string, c: ClubDetails): string {
  const he = locale === "he";
  const name = he ? c.business_name_he || c.business_name_en : c.business_name_en || c.business_name_he;
  const address = he ? c.address_he || c.address_en : c.address_en || c.address_he;
  const extra = [
    name && (he ? `שם העסק: ${name}` : `business name: ${name}`),
    c.business_number && (he ? `מספר עוסק: ${c.business_number}` : `business number: ${c.business_number}`),
    address && (he ? `כתובת: ${address}` : `address: ${address}`),
  ].filter(Boolean);
  const club = he ? "מועדון טניס השולחן צ'ולה" : "the Chole table tennis club";
  return `${what} ${[club, ...extra].join(", ")} (${he ? '"המועדון"' : '"the club"'}).`;
}

/** Where to ask: the staff, and the email and phone if the club entered them. */
export function contactLine(locale: Locale, c: ClubDetails): string {
  if (locale === "he")
    return `אפשר לפנות לצוות המועדון${c.email ? `, לכתוב אל ${c.email}` : ""}${c.phone ? `, להתקשר אל ${c.phone}` : ""}`;
  return `the club staff${c.email ? `, email ${c.email}` : ""}${c.phone ? `, phone ${c.phone}` : ""}`;
}
