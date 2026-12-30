# Chole Rank: running locally and going live

## Local development

Requires Docker and Node 22+.

```bash
npm install
npx supabase start        # local stack on ports 553xx (Studio http://127.0.0.1:55323, Mailpit http://127.0.0.1:55324)
npx supabase db reset     # applies supabase/migrations
npm run import:legacy     # 35 players, 159 rated matches, external results, avatars
npm run dev -- -p 3100
```

`.env.local` (gitignored) needs the values that `npx supabase status` prints:

| Variable | Local value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `http://127.0.0.1:55321` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `PUBLISHABLE_KEY` from `supabase status` |
| `SUPABASE_SECRET_KEY` | `SECRET_KEY` from `supabase status` |
| `CRON_SECRET` | any string |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` | `npx web-push generate-vapid-keys` |
| `VAPID_SUBJECT` | `mailto:<club email>` |
| `BOOTSTRAP_ADMIN_EMAILS` | comma-separated admin emails (used by `import:legacy -- --bootstrap-admin`) |

Login codes go to Mailpit locally (no real email is sent).

If `supabase start` fails to pull an image after `supabase link`, the link pinned production's service versions in `supabase/.temp/*-version`; delete the version file it complains about (e.g. `rest-version`) and start again.

Checks: `npm test` (includes DB tests against the local stack), `npm run typecheck`, `npm run lint`, `npm run build`.

## Going live

All accounts belong to the **club Gmail** (PLAN.md §2), so the app doesn't depend on one person.

### 1. Supabase (free) — done 2026-12-16
Project **Chole App** (`lwzrfatglbvlayglzbgp`, Frankfurt), org owned by the club Gmail; Elan's personal account is an Administrator (Developer can't push auth settings or read the secret key).
```bash
npx supabase link --project-ref lwzrfatglbvlayglzbgp
npx supabase db push --remote          # migrations
npx supabase config push               # auth settings; "remotes.production" in config.jsonc overrides local-only values
npx supabase projects api-keys --remote=lwzrfatglbvlayglzbgp --reveal -o json   # keys (never paste them anywhere public)
```
Supabase accepts custom email templates on the free plan only with custom SMTP, which step 3 sets up.

### 2. Data import — done 2026-12-16 (without admins)
Put the production URL and secret key in a temporary env file (never commit it), then:
```bash
BOOTSTRAP_ADMIN_EMAILS="<elan's email>,<hillel's email>" \
  npx tsx --env-file=.env.vercel-production scripts/import-legacy.ts --bootstrap-admin
```
The import reads the club's earlier match history from the gitignored `data/legacy/` folder (kept locally, never committed). It is insert-only, so it's safe to re-run after `data/legacy/roster.csv` gets Hebrew names or the gitignored `data/legacy/contacts.csv` (`legacy_id,email,phone`) gets emails and phones: it only fills empty fields. The repo is public, so contact details never go in a tracked file.

### 3. Resend (free: 3,000 emails/month, 100/day) — done 2026-12-17
1. Add domain `chole.club` (region eu-west-1, Ireland).
2. Add the DNS records Resend lists in Porkbun (step 5), as DNS only.
3. A sending-only API key limited to `chole.club` is in gitignored `.env.resend` as `RESEND_SMTP_KEY`. `remotes.production` in `supabase/config.jsonc` holds the SMTP settings (`smtp.resend.com:465`, user `resend`, sender `Chole Rank <login@chole.club>`) and a 60 emails/hour limit; push with `set -a; . ./.env.resend; set +a; npx supabase config push`. That push also uploads the bilingual code templates.
4. Notification emails (PLAN.md §10) use the same sending-only key through Resend's HTTP API: Vercel env `RESEND_API_KEY` (Production, Sensitive). They're sent from `notify@chole.club`; override with `EMAIL_FROM`. Unsubscribe links are signed with `EMAIL_TOKEN_SECRET`, falling back to `CRON_SECRET`.

### 4. Vercel (Hobby) — done 2026-12-17
1. Project `chole-app`, imported from the public GitHub repo `chole-app/chole-app` (Vercel Hobby deploys public org repos). Pushes to `main` deploy to production.
2. Environment variables, **Production only**: everything in `.env.vercel-production` (gitignored). `NEXT_PUBLIC_*` values are type Config; secrets are Sensitive. `NEXT_PUBLIC_SITE_URL=https://chole.club` is baked in at build time, so redeploy after changing it.
   - `NEXT_SERVER_ACTIONS_ENCRYPTION_KEY` (Production, Sensitive; generate once with `openssl rand -base64 32`): pins Next.js Server Action IDs across deployments on Vercel Hobby (where Skew Protection isn't active), so open PWA tabs don't hit `UnrecognizedActionError` right after a deploy. Redeploy after adding it (embedded at build time).
3. The daily cron in `vercel.json` calls `/api/cron/auto-confirm`; Vercel sends `Authorization: Bearer $CRON_SECRET` automatically. Two Monday crons call `/api/cron/club-night` (the CholeX night reminder, PLAN.md §10).
4. Domains: `chole.club`, with `www.chole.club` redirecting (308) to it.

### 5. DNS (Porkbun, account of the club Gmail)
`chole.club` is registered at Porkbun; Porkbun's nameservers serve the DNS. Auto-renew and WHOIS privacy on.
- `A @ → 216.198.79.1` and `A @ → 64.29.17.1` (Vercel)
- `CNAME www → 201ce6b3d0458768.vercel-dns-017.com` (Vercel)
- Resend's records (DKIM `TXT`, `send` records) and `TXT _dmarc → v=DMARC1; p=none;`

A Porkbun API key limited to read + DNS on `chole.club` can manage these (`.env.porkbun`, gitignored).

### 6. Launch checklist
- Hebrew names in `data/legacy/roster.csv` and emails/phones in `data/legacy/contacts.csv`, import re-run.
- Elan and Hillel log in once and see **Admin**.
- Print a QR code to `https://chole.club/login` for the club; open `https://chole.club/tv` on the club TV (use `/he/tv` or `/en/tv` once to pick its language).
- Everyone logs in before the first club night: only registered players can be picked in new matches.
