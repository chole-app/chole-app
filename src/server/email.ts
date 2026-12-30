import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { renderEmail } from "@/lib/email-template";
import { type Dict, dictFor, nameIn, type Locale } from "@/lib/i18n";
import { SITE_URL } from "@/lib/site";
import { db } from "./db";
import { type BuildMessage, pushTo } from "./push";

// Notification email (PLAN.md §10) through Resend's HTTP API.
// Production: RESEND_API_KEY (a sending-only key for chole.club). Without it, development sends to the
// local Supabase Mailpit so emails can be looked at; production without a key sends nothing.

const FROM = process.env.EMAIL_FROM ?? "CholeX <notify@chole.club>";

interface Outgoing {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** For the List-Unsubscribe header. */
  oneClickUrl: string;
}

async function deliver(mails: Outgoing[]): Promise<void> {
  if (mails.length === 0) return;
  const key = process.env.RESEND_API_KEY;
  if (key) {
    // Batch endpoint: up to 100 per request, so the free plan's 2 requests/second limit is never hit.
    for (let i = 0; i < mails.length; i += 100) {
      const res = await fetch("https://api.resend.com/emails/batch", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify(
          mails.slice(i, i + 100).map((m) => ({
            from: FROM,
            to: [m.to],
            subject: m.subject,
            html: m.html,
            text: m.text,
            headers: {
              "List-Unsubscribe": `<${m.oneClickUrl}>`,
              "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
            },
          })),
        ),
      });
      if (!res.ok) console.warn("email failed", res.status, await res.text().catch(() => ""));
    }
    return;
  }
  if (process.env.NODE_ENV === "production") return;
  const mailpit = process.env.MAILPIT_URL ?? "http://127.0.0.1:55324";
  for (const m of mails) {
    await fetch(`${mailpit}/api/v1/send`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ From: { Email: "notify@chole.club", Name: "CholeX" }, To: [{ Email: m.to }], Subject: m.subject, HTML: m.html, Text: m.text }),
    }).catch(() => console.info(`[email] ${m.to}: ${m.subject}`));
  }
}

// ------------------------------------------------------------------ unsubscribe links

function secret(): string {
  const s = process.env.EMAIL_TOKEN_SECRET ?? process.env.CRON_SECRET ?? process.env.SUPABASE_SECRET_KEY;
  if (!s) throw new Error("No secret for unsubscribe tokens");
  return s;
}

/**
 * Which emails a link turns off: match notifications, the CholeX night reminder ("night"), or
 * (admins) the new-player alerts ("admin") or the logged-match alerts ("matches").
 */
export type UnsubscribeKind = "notify" | "night" | "admin" | "matches";

export const isUnsubscribeKind = (k: unknown): k is UnsubscribeKind => k === "notify" || k === "night" || k === "admin" || k === "matches";

export const unsubscribeToken = (playerId: string, kind: UnsubscribeKind = "notify") =>
  createHmac("sha256", secret())
    .update(kind === "notify" ? `unsubscribe:${playerId}` : `unsubscribe:${kind}:${playerId}`)
    .digest("base64url")
    .slice(0, 32);

export function checkUnsubscribeToken(playerId: string, token: string, kind: UnsubscribeKind = "notify"): boolean {
  const want = Buffer.from(unsubscribeToken(playerId, kind));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

const unsubscribeQuery = (playerId: string, kind: UnsubscribeKind) =>
  `p=${playerId}&t=${unsubscribeToken(playerId, kind)}${kind === "notify" ? "" : `&k=${kind}`}`;

/** The page in the email's footer (asks before turning emails off). */
export const unsubscribeUrl = (playerId: string, lang: Locale, kind: UnsubscribeKind = "notify") =>
  `${SITE_URL}/${lang}/unsubscribe?${unsubscribeQuery(playerId, kind)}`;

/** The one-click endpoint in the List-Unsubscribe header (mail apps POST to it). */
const oneClickUrl = (playerId: string, kind: UnsubscribeKind = "notify") =>
  `${SITE_URL}/api/unsubscribe?${unsubscribeQuery(playerId, kind)}`;

/** "Unfollow <player>" in a follow email: `followerId` stops following `followedId`, without logging in. */
const unfollowToken = (followerId: string, followedId: string) =>
  createHmac("sha256", secret()).update(`unfollow:${followedId}:${followerId}`).digest("base64url").slice(0, 32);

export function checkUnfollowToken(followerId: string, followedId: string, token: string): boolean {
  const want = Buffer.from(unfollowToken(followerId, followedId));
  const got = Buffer.from(token);
  return want.length === got.length && timingSafeEqual(want, got);
}

export const unfollowUrl = (followerId: string, followedId: string, lang: Locale) =>
  `${SITE_URL}/${lang}/unsubscribe?p=${followerId}&f=${followedId}&t=${unfollowToken(followerId, followedId)}`;

/** An email footer other than the default: why this player gets it, and an extra link. */
type Footer = (t: Dict, name: string, playerId: string, lang: Locale) => { text: string; link: { label: string; url: string } };
type FooterFor = { about: { id: string; displayName: string; displayNameHe: string | null }; build: Footer };

export const followFooter = (about: FooterFor["about"]): FooterFor => ({
  about,
  build: (t, name, playerId, lang) => ({
    text: t.email.followFooter(name),
    link: { label: t.email.unfollow(name), url: unfollowUrl(playerId, about.id, lang) },
  }),
});

// ------------------------------------------------------------------ notify

/**
 * Push to every device of each player; players with no device reached get the same message by email
 * instead (unless they turned email off, or have no email). Each in their own language.
 * `email: false` for "nice to know" events that only go out as push. `kind`: what the email's unsubscribe
 * link turns off. `ttl`: see pushTo. `maxEmails`: send no more emails than this.
 */
export async function notify(
  playerIds: string[],
  build: BuildMessage,
  opts: { email?: boolean; footer?: FooterFor; kind?: "notify" | "night"; ttl?: number; maxEmails?: number } = {},
) {
  const kind = opts.kind ?? "notify";
  const ids = [...new Set(playerIds)];
  if (ids.length === 0) return;
  const reached = await pushTo(ids, build, opts.ttl);
  if (opts.email === false) return;
  const rest = ids.filter((id) => !reached.has(id));
  if (rest.length === 0) return;
  const { data } = await db()
    .from("players")
    .select("id, email, preferred_lang, email_notifications, status, auth_user_id")
    .in("id", rest);
  const mails: Outgoing[] = [];
  for (const p of data ?? []) {
    if (!p.email || !p.email_notifications || p.status !== "active" || !p.auth_user_id) continue;
    const lang: Locale = p.preferred_lang === "en" ? "en" : "he";
    const t = dictFor(lang);
    const msg = build(t, (x) => nameIn(x, lang));
    const unsub = unsubscribeUrl(p.id, lang, kind);
    const footer = opts.footer?.build(t, nameIn(opts.footer.about, lang), p.id, lang);
    mails.push({
      to: p.email,
      oneClickUrl: oneClickUrl(p.id, kind),
      ...renderEmail({
        lang,
        title: msg.title,
        body: msg.body,
        url: `${SITE_URL}/${lang}${msg.url === "/" ? "" : msg.url}`,
        cta: t.email.open,
        footer: footer?.text ?? t.email.footer,
        footerLink: footer?.link,
        unsubscribeLabel: kind === "night" ? t.email.unsubscribeNight : t.email.unsubscribe,
        unsubscribeUrl: unsub,
        siteUrl: SITE_URL,
      }),
    });
  }
  const max = opts.maxEmails ?? mails.length;
  if (mails.length > max) console.warn(`${kind}: ${mails.length - max} emails over the limit were not sent`);
  try {
    await deliver(mails.slice(0, max));
  } catch (e) {
    console.warn("email failed", e);
  }
}

/**
 * notify() after the response is sent, so the player who acted doesn't wait for push and email
 * delivery. For Server Actions and Route Handlers; the cron awaits notify() directly.
 */
export function notifyLater(...args: Parameters<typeof notify>) {
  after(() => notify(...args));
}

/** Alerts active admins when an imported or admin-added player links their login for the first time. */
export function notifyFirstLogin(p: {
  id: string;
  displayName: string;
  displayNameHe: string | null;
  email: string | null;
}) {
  return emailAdmins(
    "admin",
    (t, name) => ({
      title: t.push.firstLogin(name(p)),
      body: p.email ? t.push.firstLoginBody(p.email) : undefined,
      url: `/players/${p.id}`,
    }),
    { except: [p.id] },
  );
}

// ------------------------------------------------------------------ admin alerts

/**
 * Emails every active admin who has that kind of alert on (always by email, whether or not they have
 * push), each in their own language. "admin": sign-ups and first logins; "matches": logged matches.
 * `except`: players the alert is about, if they are admins themselves.
 */
export async function emailAdmins(kind: "admin" | "matches", build: BuildMessage, opts: { except?: string[] } = {}) {
  const { data } = await db()
    .from("players")
    .select("id, email, preferred_lang, admin_alert_emails, admin_match_emails, auth_user_id")
    .eq("role", "admin")
    .eq("status", "active");
  const mails: Outgoing[] = [];
  for (const p of data ?? []) {
    const on = kind === "admin" ? p.admin_alert_emails : p.admin_match_emails;
    if (opts.except?.includes(p.id) || !p.email || !on || !p.auth_user_id) continue;
    const lang: Locale = p.preferred_lang === "en" ? "en" : "he";
    const t = dictFor(lang);
    const msg = build(t, (x) => nameIn(x, lang));
    mails.push({
      to: p.email,
      oneClickUrl: oneClickUrl(p.id, kind),
      ...renderEmail({
        lang,
        title: msg.title,
        body: msg.body,
        url: `${SITE_URL}/${lang}${msg.url === "/" ? "" : msg.url}`,
        cta: t.email.open,
        footer: t.email.adminFooter,
        unsubscribeLabel: t.email.unsubscribe,
        unsubscribeUrl: unsubscribeUrl(p.id, lang, kind),
        siteUrl: SITE_URL,
      }),
    });
  }
  try {
    await deliver(mails);
  } catch (e) {
    console.warn("admin email failed", e);
  }
}
