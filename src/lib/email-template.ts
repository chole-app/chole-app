// Notification emails: one simple bilingual-ready layout, rendered in the recipient's language.
// Pure (no server imports) so it can be unit-tested and previewed.

import { dirOf, type Locale } from "./i18n";

export interface EmailContent {
  lang: Locale;
  /** Subject and heading. */
  title: string;
  body?: string;
  /** Absolute URL of the button. */
  url: string;
  cta: string;
  /** Footer: why you get this, and the unsubscribe link. */
  footer: string;
  /** Another link in the footer, before the unsubscribe one. */
  footerLink?: { label: string; url: string };
  unsubscribeLabel: string;
  unsubscribeUrl: string;
  siteUrl: string;
}

const esc = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function renderEmail(c: EmailContent): { subject: string; html: string; text: string } {
  const dir = dirOf(c.lang);
  const align = dir === "rtl" ? "right" : "left";
  const site = c.siteUrl.replace(/\/+$/, "");
  const font = "-apple-system,BlinkMacSystemFont,'Segoe UI',Arial,'Noto Sans Hebrew',sans-serif";
  const html = `<!DOCTYPE html>
<html lang="${c.lang}" dir="${dir}">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(c.title)}</title></head>
<body style="margin:0;padding:0;background:#f4f2ee;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f2ee;">
<tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}" style="max-width:480px;background:#ffffff;border-radius:16px;font-family:${font};color:#1c1c1c;text-align:${align};">
<tr><td style="padding:24px 24px 8px;">
<img src="${esc(site)}/icon-192.png" width="44" height="44" alt="Chole Rank" style="border-radius:10px;display:block;">
</td></tr>
<tr><td style="padding:8px 24px 0;font-size:20px;font-weight:700;line-height:1.35;">${esc(c.title)}</td></tr>
${c.body ? `<tr><td style="padding:8px 24px 0;font-size:16px;line-height:1.5;color:#444;">${esc(c.body)}</td></tr>` : ""}
<tr><td style="padding:20px 24px 24px;">
<a href="${esc(c.url)}" style="display:inline-block;background:#1c1c1c;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 20px;border-radius:10px;">${esc(c.cta)}</a>
</td></tr>
</table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" dir="${dir}" style="max-width:480px;font-family:${font};text-align:${align};">
<tr><td style="padding:12px 24px;font-size:12px;line-height:1.5;color:#777;">
${esc(c.footer)} ${c.footerLink ? `<a href="${esc(c.footerLink.url)}" style="color:#777;">${esc(c.footerLink.label)}</a> · ` : ""}<a href="${esc(c.unsubscribeUrl)}" style="color:#777;">${esc(c.unsubscribeLabel)}</a>
</td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
  const text = [c.title, c.body, "", `${c.cta}: ${c.url}`, "", c.footer, c.footerLink && `${c.footerLink.label}: ${c.footerLink.url}`, `${c.unsubscribeLabel}: ${c.unsubscribeUrl}`]
    .filter((l) => l !== undefined)
    .join("\n");
  return { subject: c.title, html, text };
}
