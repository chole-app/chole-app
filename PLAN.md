# Chole Rank (`chole.club`) — Technical Design & Implementation Plan

> **Status:** v1 built and tested locally (see DEPLOY.md); waiting on the club accounts to go live. Revised 2026-12-16 after an external review and the decisions in §17.
> **Data:** the club's earlier match history is kept locally in the gitignored `data/legacy/` folder.

## 1. Goal

Build a mobile-first **PWA** that becomes the home of the Chole Sport table tennis club's ladder:
- It lives at **`chole.club`** and runs on free tiers (**$0/month**).
- It is fully separate from `cholesport.co.il`'s existing site.
- It supports **Hebrew (RTL, default) and English (LTR)**.
- It imports the club's existing players, photos and **full match history** on Day 1.

---

## 2. Decisions at a glance

| Area | Decision |
|---|---|
| Stack | Next.js (App Router) + Supabase (Postgres, Auth, Storage) + Vercel Hobby |
| UI | **shadcn/ui** (Radix + Tailwind), with Recharts (rating chart), TanStack Table (admin tables), Drawer (mobile bottom sheets), InputOTP (login), Sonner (toasts). Only RTL-safe Tailwind classes (`ms-/me-/ps-/pe-/start-/end-`). The root layout sets `<html dir>` **and** wraps the app in Radix `<DirectionProvider dir>`, so drawers, selects, dialogs and keyboard navigation mirror correctly. |
| Brand | Taken from `cholesport.co.il`, stored in `brand/`: the site's shadcn theme tokens (`brand/theme.css`: ink `#0f1e18`, orange accent `#df8928`, light green-grey background), the **Rubik** font (Hebrew + Latin), the CHOLE wordmark (black, inverted on the dark `/tv`), and the club's icons. PWA `theme_color` `#df8927`. |
| Accounts / hosting | Supabase, Vercel, Resend (and GitHub for the repo) live under a **new dedicated club Gmail**, so the app doesn't depend on any one person. Elan has access. |
| Admin tooling | **Built in-app, no admin framework.** Supabase Studio is for the developer only, for rare raw fixes. |
| Data access | **Server-only.** Server Components and Server Actions use the service-role client. RLS is on with **no client policies** (deny-all). The browser never queries Supabase directly. |
| Ratings | **Glicko-2, computed on read** by replaying all confirmed matches. The result is cached under the Next cache tag `ratings`. No stored rating columns. |
| Day-1 roster | **35 players**: everyone with club Chole (30), plus the 5 non-Chole players who have played them |
| Day-1 ratings | **Replay of all imported matches between roster players**, with everyone starting at **1500** |
| Reliability | **"Provisional"** tag for players with fewer than 5 rated matches; they are listed below established players. No CL%. |
| Inactivity | The rating number doesn't change, but uncertainty (RD) grows each idle day. After **60 days** without a match a player moves to an "Inactive" section. |
| Auth | Email + **6-digit OTP** (Supabase Auth, custom SMTP via Resend) |
| Onboarding | The admin enters an imported player's email, and the first login with it **auto-links** the account. **Unknown emails self-sign-up instantly.** |
| Who you can log against | **Registered players only, including for admins.** Both players in any new match must have signed in at least once. |
| Match format | Singles; Bo3 / Bo5 / Bo7. **The logger remembers your last format** (first-time default Bo5). Game points are **optional**. |
| Confirmation | The opponent confirms or disputes. Unanswered matches **auto-confirm after 24 h**. A 1-tap `wa.me` nudge is available, and admins resolve disputes. |
| Admins | A `role` flag on a player (**admins must be players**). Initial admins: **Elan Perach and Hillel Isaacs**. All admin actions go to an audit log. |
| Avatars | Imported with the match history. **Players can change or remove their own photo; admins can add or change any player's photo.** |
| Notifications | In-app badges, `wa.me` links and **Web Push**; **email** for players with no push device (§10). |
| v1 extras | What-If preview, head-to-head, Club TV `/tv`, monthly highlights & badges, Web Push |
| Visibility | The ladder, profiles, match feed and `/tv` are public and read-only. Login is required to log, confirm, dispute, upload a photo or administer. |
| Time zone | `Asia/Jerusalem` for dates, "today" and month boundaries |

---

## 3. Architecture

```mermaid
flowchart TD
    subgraph Client["PWA (chole.club)"]
        UI["Next.js UI (he RTL / en LTR)"]
        SW["Service Worker (push only, no fetch caching)"]
    end
    subgraph Vercel["Vercel Hobby"]
        RSC["Server Components (reads)"]
        SA["Server Actions (writes, auth + role checks)"]
        Engine["replay(): Glicko-2 + stats + badges (pure TS, cached by tag 'ratings', 5 min expiry) + withNow() per request"]
        Cron["Daily cron: finalize auto-confirms, send push, keep DB awake"]
    end
    subgraph Supabase["Supabase Free"]
        Auth["Auth (email OTP, SMTP = Resend)"]
        DB["Postgres (RLS on, deny-all)"]
        Storage["Storage: public 'avatars' bucket"]
    end
    UI --> RSC --> Engine --> DB
    UI --> SA --> DB
    SA --> Auth
    SA -- signed upload URL --> UI
    UI -- upload --> Storage
    SA --> Push["Web Push (VAPID)"] --> SW
    UI -. share .-> WA["wa.me links"]
    Cron --> SA
```

**Why compute on read:** the club has tens of players and thousands of matches at most, so a full replay takes milliseconds. Not storing derived data rules out several problems at once:
- ratings drifting out of sync with matches
- races between two confirms that each rewrite ratings
- the need for multi-statement transactions, which `supabase-js` lacks
- "recalculate" buttons

### Caching: what is cached vs. computed per request
- **Cached:** `getReplay()` replays all `confirmed` matches. Its result depends only on DB contents, never on the clock.
  - It is cached with tag `ratings` and a **5-minute expiry** as a safety net.
  - Every Server Action that writes matches or players calls `revalidateTag('ratings')`.
  - `revalidateTag` is **never** called during a Server Component render (Next.js doesn't allow it).
- **Per request, cheap and uncached:** `withNow(replay, now)` applies everything that depends on today's date:
  - idle-day RD growth up to today
  - the inactive flag (60+ days since last match)
  - overdue pending matches, found by a **tiny uncached query** `WHERE status='pending' AND auto_confirm_at <= now()` (served by the `(status, auto_confirm_at)` index), never from the 5-minute cached replay payload
- **If any match is overdue**, the request replays again including it (milliseconds), so ratings are right immediately. It also schedules `after(() => finalizeOverdue())` to write the status after the response is sent.

### Auto-confirm finalization
`finalizeOverdue()` is a single atomic statement. Only the rows it returns get a push notification and trigger `revalidateTag('ratings')`, so two overlapping callers can never double-notify:
```sql
UPDATE matches SET status='confirmed', confirm_source='auto_24h', confirmed_at=now()
WHERE status='pending' AND auto_confirm_at <= now()
RETURNING *;
```
In supabase-js this is `.update(...).eq('status','pending').lte('auto_confirm_at', now).select()`, which is one statement and needs no SQL function.

It runs from two places:
- the `after()` hook above
- the **daily Vercel cron**: `/api/cron/auto-confirm` rejects requests without `Authorization: Bearer ${CRON_SECRET}`, which Vercel sends automatically

The cron also prevents the free Supabase project from **pausing after 7 idle days**.

### DNS (domain owner)
- `CNAME rank → cname.vercel-dns.com`
- Resend sending domain on `chole.club`: SPF/DKIM `TXT` records and the bounce `MX` record, exactly as Resend's dashboard lists them

No changes to the existing `cholesport.co.il` site.

---

## 4. Data model

```mermaid
erDiagram
    players ||--o{ matches : "player_a / player_b"
    players ||--o{ push_subscriptions : devices
    players ||--o{ admin_actions : actor
    players ||--o{ external_results : "abroad / non-roster"

    players {
        uuid id PK
        text display_name
        text display_name_he "nullable"
        text legacy_id UK "nullable"
        text role "player | admin"
        text status "active | deactivated"
        text email UK "nullable"
        text phone "nullable; E.164 (+9725...); private"
        uuid auth_user_id UK "nullable; registered = not null"
        text avatar_path "nullable; avatars/players/<id>.webp"
        int avatar_version
        int last_best_of "3 | 5 | 7, default 5"
        text preferred_lang "he | en"
        uuid merged_into FK "nullable; set when merged"
        timestamptz created_at
    }
    matches {
        uuid id PK
        uuid player_a_id FK
        uuid player_b_id FK
        uuid submitted_by FK "null for imports"
        int best_of "3 | 5 | 7"
        int sets_a
        int sets_b
        jsonb game_scores "nullable [{a:11,b:8},...]"
        text status "pending | confirmed | disputed | voided | cancelled"
        text confirm_source "opponent | auto_24h | admin | import"
        text dispute_reason "visible only to the two players and admins"
        timestamptz cancelled_at
        date played_on
        timestamptz auto_confirm_at
        timestamptz confirmed_at
        text legacy_result_id UK "nullable; import idempotency"
        timestamptz created_at
    }
    external_results {
        uuid id PK
        uuid player_id FK
        text opponent_name
        text opponent_legacy_id
        boolean won
        int sets_for
        int sets_against
        jsonb game_scores
        text event_name
        date played_on
        text legacy_result_id "UNIQUE (player_id, legacy_result_id)"
    }
    push_subscriptions {
        uuid id PK
        uuid player_id FK
        text endpoint UK
        text p256dh
        text auth
        timestamptz created_at
    }
    admin_actions {
        uuid id PK
        uuid actor_player_id FK
        text action
        text target_type
        uuid target_id
        jsonb before
        jsonb after
        timestamptz created_at
    }
```

**Constraints:**
- `CHECK (player_a_id <> player_b_id)`
- `CHECK (best_of IN (3,5,7))`
- set-score validity enforced in SQL: the winner has `(best_of+1)/2` sets and the loser fewer
- an index on `(status, auto_confirm_at)`
- `CHECK (email = lower(btrim(email)))`. Server Actions also normalize emails before every read and write.
- `CHECK (phone ~ '^\+[1-9][0-9]{7,14}$')`. Israeli local numbers like `054-…` are normalized to `+97254…` on input; Israeli landlines and VoIP numbers are refused (the number is for WhatsApp).
- `external_results`: `UNIQUE (player_id, legacy_result_id)`
- `avatars` bucket, created in the migration: public read, `file_size_limit = 204800` (200 KB), `allowed_mime_types = {image/webp, image/png, image/jpeg}`
- `avatar-originals` bucket: **private**, 200 KB, webp only. The full photo an avatar was cropped from, under the same path as the avatar

**Postgres functions (RPC):** only `merge_players` (§7). Everything else is a single-statement write through `supabase-js`. An admin action and its `admin_actions` row are two writes, and a rarely-missing audit row is accepted for v1.

**Derived, never stored:** rating, RD, volatility, provisional and inactive flags, rank, peak, W-L (matches and games), streak, per-match deltas, rating-history points, H2H, monthly awards. These are all outputs of `replay()`.

**Terms and privacy:** `/terms` and `/privacy`, Hebrew and English in `src/lib/legal.ts`, linked at the bottom of every page. The club's business details in them come from `club_details` (Admin → Settings), never from the code: the repo is public. Update the privacy policy whenever the app collects, shows or shares something new.

**Privacy:** public pages render through a `toPublicPlayer()` helper that selects explicit columns, so `email`, `phone`, `auth_user_id` and push data never reach a client component. RLS deny-all is the backstop.

---

## 5. Rating engine (`src/lib/rating/`)

- **Glicko-2**, with every player starting at `r = 1500`, `RD = 350` (admin setting `starting_rd`), `σ = 0.06`, `τ = 0.5`.
- **Each match is its own update**, applied in `(played_on, created_at, id)` order. The outcome is 1 or 0 (match win/loss only; the set margin is ignored).
- **Idle-time uncertainty:** before a player's match, apply `φ² ← φ² + d·σ²` for the `d` whole days since their previous match. This is Glicko-2's own idle-period step, with one rating period per day, capped at RD 350. `withNow()` (§3) applies the same step up to today.
  - **Units:** `φ` and `σ` are on Glicko-2's internal scale, where `φ = RD / 173.7178`. Convert from RD, apply the step, convert back.
  - `d = max(0, days between calendar dates in Asia/Jerusalem)`. `played_on` is already a date, and "today" is taken in Asia/Jerusalem.
  - Effect: RD 60 grows to about 80 after a month idle and about 210 after a year.
  - The rating number itself never decays.
- **Provisional:** fewer than 5 rated matches. The ladder lists established players by rating, then provisional players, then inactive players (60+ days since their last match).
- **Peak rating** counts only from the match where the player becomes established (their 5th rated match). This keeps a newcomer's early jumps (up to about +250 from RD 350) from becoming a permanent peak.
- **What-If:** a pure function `preview(a, b)` returns both players' deltas for each outcome (`Win +18 / Loss −9`).
- **Match results only:** the 36 manual rating adjustments in the old records (including the 2026-11-10 cuts) are ignored. A local Python simulation previews the Day-1 ladder.
- **Only matches with both players on the roster count.** Imported matches against anyone else go to `external_results` and are shown on profiles as "external", not rated.
- **Retroactive changes are expected:**
  - Backdated or late-confirmed matches reorder history, and other players' past deltas may shift.
  - Non-admins can backdate up to 7 days, and nobody can enter a future date.
  - Notifications never quote a rating delta.
- **Deactivated players stay in the replay.** Deactivating someone never changes their opponents' ratings, history or W-L. They are only filtered out of the ladder display and the opponent picker. Merged-away profiles have no matches left, because the merge moves them.
- **Deterministic ordering:**
  - Ladder within each section: unrounded rating DESC, then rated matches DESC, then `display_name` ASC.
  - Award tie-breakers (§11).

---

## 6. Importing earlier matches (`scripts/import-legacy.ts`)

The import script is **insert-only**: it adds what's new and **never updates or deletes an existing row or file**. One exception: it **fills empty fields** (`name_he`, `email`, `phone`) on existing players from `data/legacy/roster.csv`, but only where the DB value is still null. That way emails the club collects later can be loaded by rerunning it. Rerunning it before launch can't overwrite live edits, such as:
- names edited in Settings
- a Hebrew name, email, login or role
- a match an admin voided
- a photo a player removed or replaced

1. Read `data/legacy/players.json`, `matches.json` and `data/legacy/roster.csv` (`name_he`, `email`, `phone`).
2. **Roster:**
   - players whose club is `Chole` / `CHOLE` / `Cole` (30)
   - plus non-Chole players with at least 1 match against them: Ben Behar, Tamir Hovav, Shai Lilintal, Tom Arie, Avraham Harazi
   - total: 35
3. **Insert new players** by `legacy_id` (`ON CONFLICT DO NOTHING`), with names title-cased (`MAURIZIO UZZIELLI`, `GILI MERKUR`, `shai lilintal`). `role='admin'` for the emails in `BOOTSTRAP_ADMIN_EMAILS` (Elan, Hillel) is set only on insert, or once by a separate `--bootstrap-admin` flag.
4. **Matches:**
   - Insert by `legacy_result_id` (`ON CONFLICT DO NOTHING`) with `status='confirmed'` and `confirm_source='import'`. A match an admin voided stays voided on rerun.
   - Infer `best_of` from the sets (winner has 2 → Bo3, 3 → Bo5, 4 → Bo7).
   - Store game scores as `{a,b}`, converted from the winner-perspective encoding of the old records.
   - Any match whose players aren't both on the roster becomes an `external_results` row for the roster player in it (`ON CONFLICT (player_id, legacy_result_id) DO NOTHING`).
5. **Avatars:**
   - Take the 24 originals in `data/legacy/avatars/` (mostly 640×640).
   - Center-crop to a square (Ben Behar's is 932×2048) and resize to **256×256 WebP** with `sharp`.
   - Upload to `avatars/players/<id>.webp` **only for players inserted in this run**. Existing players' photos are never touched, so a removed photo doesn't come back. Players with only a default silhouette get none.
6. Print a summary of what was inserted and what was skipped as already present. Spot-check it against the old records (e.g. Dan 66W–29L before excluding external matches).

---

## 7. Auth, accounts and roles

- **Login:** `/login` → email → 6-digit code. The Supabase email template shows `{{ .Token }}`, not a magic link (magic links open Safari instead of the installed PWA on iOS).
  - The code screen has a **"Change email"** back button and a **"Resend code"** button with a **60 s cooldown**, matching Supabase's own minimum interval between code emails, so the button never offers something Supabase would reject.
  - **Return to where you were:** `/login?next=…` keeps `next` through the code step and redirects there after login. For example, an opponent tapping a WhatsApp link while logged out lands on `/matches/[id]` ready to confirm.
  - `next` is accepted **only if it's a same-site path**: it starts with a single `/`, with no `//`, no `\` and no scheme. Anything else falls back to `/`, so the parameter can't redirect people to other sites.
- **Identity on the server:** `src/server/auth.ts` is the whole security boundary, because the DB client bypasses RLS.
  - It verifies the user with `supabase.auth.getUser()` (or `getClaims()`), **never `getSession()`**, which only reads the cookie without verifying it.
  - Every protected Server Action goes through it.
- **After a successful OTP**, a server action runs `linkOrCreatePlayer()` on the normalized (lowercased, trimmed) email:
  1. If a player row already has this `auth_user_id`: if it's **deactivated**, refuse with a clear message; otherwise continue as that player.
  2. Otherwise, if an unlinked player has this `email` (set by an admin): if it's deactivated, refuse; otherwise link it.
  3. Otherwise, **self-signup**: a short onboarding screen (name EN, optional name HE, required phone, optional photo) creates a player, active immediately and provisional at 1500. A deactivated player can never fall through to this step.
     - `/welcome` shows a one-line hint: *"Played at Chole before this app? Finish signing up and tell an admin to merge your imported match history."*
     - Every self-signup sends admins a push ("New player: <name>"), so duplicates get caught the same night.
     - **Interrupted signup:** someone can pass the code step and close the tab before submitting `/welcome`, leaving a login with no player profile.
       - `requirePlayer()` and protected pages detect this and redirect to `/welcome?next=<current path>`.
       - `/welcome` carries `next` through (same-site paths only) and redirects there after the profile is created. An opponent who arrives from a WhatsApp link and signs up still lands on that match.
- **"Registered"** means `auth_user_id IS NOT NULL`. Only registered, active players appear in the match logger's opponent picker.
- **Email edits:** an admin can set or change `email` only while the player is unlinked. Once `auth_user_id` is set, the email field is locked, so a linked account can't be silently pointed at another address.
- **Merge** is the Postgres function `merge_players(source_id, target_id, actor_id)`, which runs as one transaction:
  1. **Refuse** if both profiles have an `auth_user_id`.
  2. Void matches between the two players **without rewriting their player IDs**, so the no-self-match check can't be broken.
  3. Move the source's other matches (both `player_a_id`/`player_b_id` **and `submitted_by`**) and `push_subscriptions` to the target. Move `external_results` with `ON CONFLICT (player_id, legacy_result_id) DO NOTHING`, then delete what's left on the source.
  4. If the source has the login: clear `email` and `auth_user_id` on the source **first**, then set them on the target (the order avoids unique-constraint clashes).
  5. **Role:** the target keeps the higher of the two roles (admin wins).
  6. **Photo:** the target keeps its own photo. If it has none, it takes the source's `avatar_path`/`avatar_version`.
  7. Set `source.merged_into = target`, set `source.status = 'deactivated'`, re-point earlier merges (`UPDATE players SET merged_into = target WHERE merged_into = source`, so A→B→C redirects in one hop), and write the `admin_actions` row.
  - `/players/<source>` redirects to `/players/<target>`.
  - `admin_actions.actor_player_id` keeps pointing at whoever acted. History isn't rewritten.
- **Admins:**
  - `players.role = 'admin'`, so every admin is also a player.
  - Every admin Server Action and the `/admin` layout call `requireAdmin()`, which re-reads the role from the DB on every request.
  - Admins can promote or demote other admins. The last admin can't be demoted.
- **Deactivated players:** `requirePlayer()` and `requireAdmin()` reject them in every protected Server Action, not only at login. Their history stays and they're hidden from the ladder.

## 8. Avatars

- **Display:** an `<Avatar>` component that shows the photo (`rounded-full object-cover`) when `avatar_path` is set. Otherwise it shows initials on a color derived from a hash of the player's id. Hebrew names take the first letter of the first and last word. It falls back to initials if the image fails to load.
- **URL:** `${SUPABASE_URL}/storage/v1/object/public/avatars/${avatar_path}?v=${avatar_version}`, rendered with `unoptimized` (no Vercel image optimization quota).
- **Change photo (own profile, or any player's by an admin from Admin > Players, with an audit row):**
  1. The phone crops and resizes the image to a 256×256 WebP of about 20 KB.
  2. A Server Action verifies the user and issues a signed upload URL for `players/<own id>.webp` with `{ upsert: true }` (without it, a second upload fails with 409).
  3. The client uploads, then the action **sets `avatar_path = 'players/<own id>.webp'`** and bumps `avatar_version`.
     - If the previous `avatar_path` pointed at a different file (inherited from a merged profile, §7), the action deletes that old file.
  4. Limits are enforced **by the bucket** (200 KB; webp/png/jpeg, §4), because the phone-side resize can't be trusted.
- **Full photo:** a newly picked photo is also kept uncropped (downscaled) in the private `avatar-originals` bucket, so the crop can be changed later. Only the player and admins can open it, through a link that a Server Action signs for 60 seconds when they tap "Edit photo".
- **Remove photo:** own profile only. It deletes the Storage objects `avatar_path` points to in both buckets (which may be inherited files) and clears `avatar_path`.
- **Admins can add or change photos, but not remove them.**

## 8b. Following players

- A Follow button on another player's profile (`follows` table). Following always covers wins and losses; there are no per-player options.
- When a match is **first** confirmed (by the opponent, automatically or by an admin), followers of either player are told: push if they have a device with notifications on, otherwise email, per their profile settings. Later edits, voids and restores stay quiet.
- One message per match, also for someone who follows both players. The two players themselves get none.
- Follows are private: nobody can see who follows them. Profile settings list the players you follow. Merging profiles moves follows.

## 8c. At the club now

- A player is at the club if they tapped "I'm here" (two hours, or until "I left"), or for one hour after a match of theirs is logged.
- Pending and confirmed matches count; disputed, cancelled and voided ones don't, and neither does a match logged for an earlier day. The hour runs from when the match was logged, not when it was confirmed.
- "I left" takes a player off at once, even after a recent match. If an opponent logs a match within an hour after that, they stay off; logging one themselves, or tapping "I'm here", brings them back.
- **Only logged-in players see any of this**, since it says where someone is. `/tv` shows it only if the TV's browser is logged in.
- Shown as: a thin green line, slowly fading between two shades, around the player's photo everywhere; up to three photos in the ladder's "Today at the club" bar (for logged-in players the bar is always there, so the first to arrive can check in, and nothing else is added above the ladder); and the full list with the button at the top of Today.
- `check_ins` has one row per player, overwritten each time and deleted by the daily cron: no history is kept. Open apps ask `/api/active` every minute and when changing pages, and remove players on time by themselves.

## 9. Match flow

- **Log** (`/log`, target under 10 seconds). A player with no phone must add one first (checked by the page and by `logMatch`):
  1. Pick an opponent: recent opponents as chips, plus search over registered players.
     - Search matches **both** `display_name` and `display_name_he`, whatever the UI language (also in admin player search).
     - Everywhere in the Hebrew UI, a player's name falls back to `display_name` when `display_name_he` is empty.
  2. The What-If preview shows.
  3. Tap a set score. The scores come in two labeled groups, each with that player's avatar, so there's no ambiguity about who won:
     - **"I won":** `3-0` `3-1` `3-2`
     - **"[Opponent] won":** `3-0` `3-1` `3-2`
     - The groups follow the chosen format (Bo3 shows `2-0` `2-1`). Numbers are wrapped in `dir="ltr"`. The format row defaults to your `last_best_of`.
  4. Optionally add game points.
  5. Submit, and the match page opens (no pop-up), with ball fireworks if you won. "Remind on WhatsApp" there sends a link to `/matches/[id]`.
     - If the opponent has a `phone`, it opens a chat with them directly: `wa.me/<digits>?text=…`.
     - Otherwise it opens the generic share (`wa.me/?text=…`) and you pick the chat.
     - The number is used only to build this link, for players who share a match. It's never shown on any public page.
- **Duplicate warning (soft, never a block):** same-evening rematches are common (in the imported data, 15 pairs played 2–3 matches on one day).
  - If the same pair already has a **pending** match on the same `played_on` (either orientation), show it with two actions: **"Confirm theirs instead"** and **"Log as another match today"**.
- **Match page `/matches/[id]`:** the single target for WhatsApp links, push notification clicks and feed rows. What it shows by state and viewer:
  - **pending:**
    - opponent: Confirm / Dispute, with the auto-confirm countdown
    - submitter: Edit / Cancel
    - **logged out:** a prominent **"Log in to confirm or dispute"** button linking to `/login?next=/matches/[id]`
    - anyone else: read-only
  - **disputed:** a "Waiting for admin review" badge. The `dispute_reason` is shown **only to the two players and admins**, because match pages are public. Both players are locked out of every action; only admins can resolve it.
  - **cancelled:** "This match was cancelled by <name>" (not a 404), so a late WhatsApp tap makes sense.
  - **voided:** "This match was voided by an admin."
  - **confirmed:** the result, game points and both players' rating deltas.
  - An unknown id renders a custom `not-found.tsx`.
- **Opponent:** confirm or dispute (with a reason). Confirming a match they won plays the ball fireworks.
- **Dispute after confirmation:** once a match counts, either player can still dispute it for `club_settings.dispute_hours` (default 48, 0 = off, Admin → Settings) after it was confirmed; auto-confirmed matches count from `auto_confirm_at`. It leaves the ratings until an admin resolves it. One dispute per match (`matches.disputed_at`), so the admin's decision is final.
- **Submitter:** can cancel or edit while the match is pending.
  - **Cancel** sets `status='cancelled'` and `cancelled_at`; the row is kept, not deleted.
  - Cancelled matches are excluded from the replay, the feed and the duplicate warning.
  - **Editing** resets `auto_confirm_at` and **sends the opponent a push asking them to re-confirm**.
- **No lost updates:** every pending-state action (confirm, dispute, edit, cancel) updates with `.eq('status','pending')` and checks that exactly 1 row changed. If 0 rows changed, it shows a toast, "This match was already updated", and refreshes. Admin actions on a match check the status they expect in the same way.
- **Disputed matches** pause the 24 h timer and go to the admin queue. Players can't edit, cancel or confirm them: the pending-only check enforces this, and the UI shows no buttons.
- **Admin:**
  - enter a match between any two **registered** players (confirmed immediately)
  - edit, void or un-void any match
  - resolve disputes: confirm, edit-then-confirm or void
  - force-confirm a pending match
  - An admin resolving their own match is allowed but flagged in the queue and the audit log.
- **Validation (shared client and server):**
  - Set scores must be valid for the chosen format.
  - Game points, when given: the winner has at least 11, wins by 2 from 10–10, and game wins match the set score.
  - No self-matches.
  - Non-admins must be one of the two players, and can backdate at most 7 days.
  - **No future dates** for anyone, admins included: `played_on <= today` in Asia/Jerusalem, checked on the server.

## 10. Notifications

Each event goes out as push to every device of the player. **"Email" events go by email instead to players with no push device reached**, unless they turned email off (settings switch, or the unsubscribe link in every email). Everything is in the recipient's `preferred_lang`; Hebrew emails are right-to-left. The admin who acts never gets notified about their own match.

| Event | In-app badge | Push | Email | Other |
|---|---|---|---|---|
| A match logged against you | ✓ | ✓ | ✓ | The submitter can share a `wa.me` link |
| Your pending match was edited by the submitter | ✓ | ✓ | ✓ | Asks you to re-confirm |
| Your match disputed | ✓ | ✓ | ✓ | |
| A dispute is opened (to admins) | ✓ (admin) | ✓ | ✓ | |
| A dispute is resolved | | ✓ | ✓ | |
| An admin added, edited, voided, restored or force-confirmed your match | | ✓ | ✓ | Opponent name, score from your side, date |
| You're about to drop to the inactive list (days 53–60 idle) | | ✓ | ✓ | Daily cron; once per idle stretch (`players.inactivity_warned_for`) |
| CholeX night tonight (Mondays) | | ✓ | ✓ | Monday cron; own switch (`players.club_night_reminders`), opens `/today` |
| Your match confirmed or auto-confirmed | | ✓ | | |
| A pending match against you was cancelled | | ✓ | | |
| A prize is redeemed (to the other admins) | | ✓ | ✓ | Opens Admin → Prizes |
| A new player self-signed up (to admins) | ✓ (admin) | ✓ | | Helps catch duplicates for merging |

- **Web Push:**
  - `public/sw.js`, VAPID keys in env, the `web-push` package on the server
  - The service worker handles **only** `push` and `notificationclick`. It has **no `fetch` handler and no caching**, so pages and Server Action responses are never served stale.
  - Push text is in the recipient's `players.preferred_lang`.
  - Every match notification opens `/matches/[id]` (`notificationclick` focuses an open window or opens one).
  - Subscriptions are stored per device, and dead endpoints (404/410) are deleted on send.
  - On iOS Safari, a dismissible bilingual banner explains how to Add to Home Screen (iOS 16.4+).
- **Email:**
  - Login codes go through Supabase Auth's SMTP (Resend).
  - Notification emails go through Resend's HTTP batch API (`src/server/email.ts`, `RESEND_API_KEY`, from `notify@chole.club`). Without a key, development sends them to the local Mailpit and production sends nothing.
  - Every email has an unsubscribe link: a page that asks first (link scanners open links), signed with an HMAC of the player id (`EMAIL_TOKEN_SECRET`, else `CRON_SECRET`). The `List-Unsubscribe` header points at a one-click `POST /api/unsubscribe`.
  - Resend free tier: 3,000 a month, 100 a day; email only goes to players push didn't reach.
- **CholeX night reminder** (`src/server/club-night.ts`, date rules in `src/lib/club-night.ts`):
  - Goes to every active player who has logged in, unless they turned it off. Admin → CholeX night has the on/off switch, the start time it mentions, and the next four Mondays to skip (`club_night`, `club_night_skips`).
  - Vercel Hobby crons run at any minute of a UTC hour and have no time zone, so there are two Monday runs (08:xx and 09:xx UTC). The handler sends only when it is 11:xx or 12:xx at the club: normally 11:00–12:00, with a 12:xx backup in summer only.
  - `club_night.last_sent_on` is claimed atomically before sending, so a second run or a duplicate cron call sends nothing.
  - The push expires at the start time, and at most 60 reminder emails go out, to leave room for login codes.

## 11. Screens

1. **Ladder `/`:**
   - established players, then provisional, then an inactive section that is collapsed by default
   - each row: rank, avatar, name, rating, last delta, 🔥 streak
   - a monthly highlights strip
   - in the header: `עב / EN` toggle and login/profile. The toggle sets the `lang` cookie, which the server reads to render the right `dir` with no flash. When logged in it also updates `players.preferred_lang`, which push notifications use.
2. **Log `/log`:** see §9.
3. **Matches `/matches`:** your "Action required" items (confirm or dispute, with a countdown), then the club feed with set scores, optional game points and deltas.
4. **Profile `/players/[id]`:**
   - rating, peak, provisional tag, match and game win rates
   - rating history chart; tap a point to see the match. The Recharts container is forced to `dir="ltr"` so time runs left to right even in Hebrew. Axis labels and tooltips stay localized.
   - badges
   - **H2H vs you** (when logged in) with What-If
   - a list of external (unrated) imported results
   - **On your own profile, a Settings drawer:**
     - change or remove your photo (§8)
     - edit your English and Hebrew display names (imported players never see `/welcome`, so this is where they add a Hebrew name)
     - phone number (required; can be changed but not cleared): used only to open WhatsApp chats about your matches, visible to admins
     - **Push notifications on/off.** Turning it on subscribes this device; on iOS Safari outside an installed app it shows the Add-to-Home-Screen hint.
     - language
     - **Sign out:** the client unsubscribes this device's push and the server deletes that `push_subscriptions` row by endpoint, so a shared phone stops getting your notifications. Then the session ends.
5. **Onboarding `/welcome`:** the self-signup form from §7, with the "merge your imported match history" hint.
6. **Match `/matches/[id]`:** see §9. The target of all WhatsApp and push links.
7. **Club TV `/tv`:** dark, 1080p, ladder plus latest matches and highlights, and a QR code to the site.
   - Refresh: a small client component calls `router.refresh()` every 30 s. It re-renders on the server and never touches the DB from the client.
   - Stay awake: request the Screen Wake Lock (`navigator.wakeLock.request('screen')`) and request it again on `visibilitychange`, because the browser releases it whenever the page is hidden.
8. **Admin `/admin`:**
   - **Players:** add, edit names, edit email (unlinked players only), edit phone, deactivate, **merge** (§7: one transaction; refused if both profiles have logins). Sort by recent activity (the default: the last sign-up, first or later login, or match logged or confirmed by that player), name, last match or missing fields
   - **Roles**
   - **Matches:** enter, edit, void/un-void, and queues for disputes, force-confirm and own-match flags
   - **Audit log** `/admin/log`
   - **Refresh ratings** button: calls `revalidateTag('ratings')`, for after a raw edit in Supabase Studio, which skips the app's cache invalidation
   - Admin screens are mobile-friendly.

### Monthly highlights & badges (computed by replay, `Asia/Jerusalem` months)
- **Most Improved:** largest rating gain in the month, minimum 3 matches, and the gain must be **above 0**. Only players who were **already established at the start of the month** are eligible. Ties: delta DESC, then matches DESC, then `display_name`.
- **Most Active:** most rated matches (at least 1). Ties: matches DESC, then wins DESC, then `display_name`.
- **Giant Slayer:** biggest upset win, where the opponent was at least 100 points higher before the match. Ties: rating gap DESC, then `played_on` DESC (most recent wins).
- **Empty states:** a highlight card with no qualifier yet (e.g. the first days of a month, before anyone has 3 matches) shows a quiet "In progress" state, never an empty slot. `/tv` hides the card instead.
- **Hot Streak 🔥:** current run of 3 or more wins; shown live, not monthly.
- **Deactivated players** are left out of current-month highlight cards. Badges they already won stay on their profile as history.
- Past monthly winners are shown as badges on profiles.
- **Club staff** (`players.club_staff`, set in Admin → Players) never get badges, highlights or the day's and week's awards, past months included: the next in line gets them. They stay on the ladder.

---

## 11b. Monthly prizes (`/prizes`)

A points-redeemable Prize Store, separate from the rating. Its goal: more matches, against more opponents, without favouring those who come almost every day. Logic in `src/lib/competition.ts` (pure), data in `src/server/competition.ts`.

- **Who sees it:** the Prizes tab in the bottom navigation, and its pages, are for admins only until **Show to everyone** is switched on in Admin → Prizes → Settings.
- **Settings:** scoring numbers, `monthly_budget_ils` (default 300), and `first_month` are in `competition_settings` (one row), edited in Admin → Prizes → Settings. The rules page is written from them.
- **Points (defaults):** each week with a match +4; each different opponent that week +2; first match ever between the two +2 more; an opponent rated above you +1 more, win or lose; beating them +1 more. Only the week's first match against each opponent counts (weeks are days 1–7, 8–14, 15–21, 22–end). No points for winning as such, and no other limits. `upset_gap` (1 = any higher rating) sets how far above counts, by the ratings at the start of the month.
- **Old columns:** `match_points`, `win_points`, `first_opponent_points`, `weekly_limit` and `opponent_limit` in `competition_settings` are left from the rules before 2026-12-31 and are not read.
- **Points never expire:** the balance is everything earned since `first_month` minus everything ever redeemed. Only the limits per player per year go by calendar year.
- **Past months are fixed:** when a scoring value changes, a database trigger keeps the old values for every finished month and for the current one in `competition_settings.month_rules`. The change applies from the 1st of the next month (right away before `first_month`), and the rules page lists what is about to change. Read one month's values with `rulesFor()`, never from the settings row.
- **Points are private:** there is no leaderboard. Players see only their own points, and admins see everyone's. A match's page shows each of its players the points it gave them (`getMyMatchPoints`), never the opponent's.
- **Held points:** points that depend on a match that can still be disputed (`dispute_hours`) show in the player's own total, with a note that they are still pending, but can't be spent until the window closes.
- **Prize Store & hard budget cap:** prizes live in `prizes` (with optional image in the `prizes` bucket). Each prize can have a monthly supply limit, per-user monthly limit, per-user yearly limit, per-user lifetime limit, and `paused_month` (inactive for the current month only). `redeem_prize` RPC enforces all limits and the hard `monthly_budget_ils` cap atomically under an advisory lock. **Players never see the budget** or what a prize costs the club: when the budget is used up, a prize simply shows as sold out this month.
- **Price in points:** `competition_settings.ils_per_point` (default ₪0.2, edited in Admin → Prizes → Settings) is what one point is worth, the same for every prize. Admins enter only a prize's shekel value; database triggers set `prizes.points_cost` from it and reprice every prize when the rate changes.
- **Player points:** Admin → Prizes → Player points lists every player's available, earned, spent and held points, with the total and its shekel value (club staff not counted). Tapping a player opens `/prizes/players/[id]` (admins only): their balance, redeemed prizes, and points match by match.
- **Prize simulator:** Admin → Prizes → Prize simulator (`src/lib/prize-forecast.ts`) estimates the wait for every prize with the real scoring code, for typical players and for our players' last 6 months. Admins can try other numbers there without saving. It also estimates the monthly cost of 20 active players, 5 of each typical kind, against the budget.
- **Who to play:** `/prizes/opponents` and a card on other players' profiles show the points the next match would give (`nextMatchPoints` in `src/lib/competition.ts`, scored with the real code; matches waiting for confirmation count as played).
- **Voucher:** `/prizes/voucher/[id]`, opened from "My redemptions" while a prize waits for pickup. Only its player can open it. It has a running clock (a screenshot stands still) and turns to "Delivered" by itself after staff mark it in Admin → Prizes.
- **Terms and conditions:** `/prizes/terms`, Hebrew and English in `src/lib/prize-terms.ts`, linked from the store, the rules and the redeem dialog.
- **Fulfillment:** redemptions start as `pending` in `prize_redemptions`. Admins mark them `delivered` or `cancelled` (which refunds the points, monthly stock, and monthly budget).
- **Club staff** earn points and see everything like other players, but can't redeem prizes (checked in `redeem_prize` too). Only staff see the notes about this: on the Prizes page, the rules and the terms. They are picked in Admin → Players (`players.club_staff`), never named in the code. `competition_settings.excluded_players` is the old list and is not read.

---

## 12. Codebase structure

```text
chole-rank/
├── brand/                        # club logo, icons, theme.css tokens (from cholesport.co.il)
├── data/legacy/                  # gitignored, local only: earlier match history, roster names, contacts, photos
├── scripts/
│   └── import-legacy.ts          # roster selection; insert-only players/matches/external/avatars
├── supabase/migrations/0001_init.sql   # tables, constraints, indexes, RLS on (no policies), bucket limits, merge_players()
├── public/  manifest.webmanifest, sw.js, icons/
├── src/
│   ├── app/
│   │   ├── layout.tsx            # <html lang dir> from cookie + Radix <DirectionProvider dir>, Rubik font, bottom nav
│   │   ├── page.tsx              # ladder + highlights
│   │   ├── login/ welcome/ log/ matches/ matches/[id]/ players/[id]/ tv/
│   │   ├── admin/                # page, players, matches, log; layout calls requireAdmin()
│   │   └── api/cron/auto-confirm/route.ts
│   ├── server/
│   │   ├── db.ts                 # service-role client (server-only)
│   │   ├── auth.ts               # getUser (never getSession), linkOrCreatePlayer, requirePlayer, requireAdmin
│   │   ├── queries.ts            # getReplay() cached (tag 'ratings', 5 min), withNow(), toPublicPlayer()
│   │   ├── finalize.ts           # finalizeOverdue(): atomic UPDATE … RETURNING, push for returned rows
│   │   └── actions/              # match.ts, profile.ts, admin.ts, push.ts (each audit-logs admin ops)
│   ├── lib/
│   │   ├── rating/glicko2.ts     # pure math incl. idle-day RD growth
│   │   ├── rating/replay.ts      # replay → ratings, stats, history, H2H, preview
│   │   ├── rating/awards.ts      # monthly highlights, streaks
│   │   ├── validation/match.ts   # format + game-point rules (shared client/server)
│   │   ├── i18n/{he,en}.ts, i18n/index.ts
│   │   ├── whatsapp.ts, push.ts
│   └── components/
│       ├── ui/                   # shadcn/ui components (owned code; left/right classes converted to logical)
│       └── ...                   # Avatar, LadderRow, LogMatch, RatingChart, ...
└── tests/
    ├── glicko2.test.ts  replay.test.ts  awards.test.ts  match-validation.test.ts
    ├── auth-roles.test.ts        # non-admin rejected, last-admin guard, self-only avatar
    └── import.test.ts            # roster selection, best_of inference, score conversion
```

---

## 13. Free-tier checklist

| Item | Risk | Handling |
|---|---|---|
| Supabase built-in SMTP | A few emails per hour, so OTP would fail | Custom SMTP via Resend |
| Supabase project pause | Pauses after 7 idle days | Daily cron touches the DB |
| Vercel Hobby cron | Once a day, imprecise timing | Not needed for correctness (§3) |
| Vercel image optimization | Monthly quota | `unoptimized`; images are pre-sized to 256 px |
| Vercel Hobby ToS | "Non-commercial" | A free club tool; revisit if monetized |
| Storage / egress | 1 GB / 5 GB | About 20 KB per avatar, so negligible |
| DB connections / cold starts | — | `supabase-js` uses HTTP (PostgREST), so no pooling concerns |

## 14. Verification

**Automated (`vitest`):**
- Glicko-2 reference values, including idle-day RD growth.
- Replay: deterministic, and voiding a match gives the same result as replaying without it.
- Provisional and inactive classification. `withNow()`: an overdue pending match counts, and the inactive flag flips after 60 days with no DB write.
- Awards: provisional players are excluded from Most Improved, and peak ignores the first 4 matches.
- `finalizeOverdue()` run twice concurrently notifies each match exactly once. The cron rejects requests without `CRON_SECRET`.
- Merge: a match between the two players is voided, not rewritten. Refused when both have logins. Email and login move to the target.
- Auth: mixed-case emails link correctly. Deactivated players are refused at login and in every action. A linked player's email can't be edited.
- Match validation: Bo3/5/7, deuce games, invalid scores, self-match, backdate limit, future dates rejected (admins too).
- Pending-state races: confirm vs. cancel/edit at the same moment, where exactly one wins and the other gets "already updated". A same-day rematch can be logged after the duplicate warning.
- `next` redirect: `//evil.com`, `https://…` and `/\evil` all fall back to `/`.
- Merge extras: `submitted_by` moves, chained `merged_into` is re-pointed, admin role is kept, photo fallback works.
- Deactivating a player leaves everyone else's replay output unchanged.
- Ordering: ladder and award tie-breakers are deterministic.
- Interrupted signup: a login with no player profile is redirected to `/welcome?next=…` and ends up on `next`.
- Match page states: logged-out pending shows the login button; cancelled shows "cancelled by"; the dispute reason is hidden from third parties; disputed matches reject player actions.
- Cancelled matches are excluded from the replay, the feed and the duplicate warning.
- Search finds players by both English and Hebrew names; the Hebrew UI falls back to `display_name`.
- Avatar after merge: uploading sets the player's own path and deletes the inherited file.
- Awards: Most Improved needs a gain above 0; Most Active needs at least 1 match; deactivated players are excluded from current cards.
- Import rerun: a voided match stays voided, an edited name stays, and a removed photo stays removed.
- Role checks.
- Import: roster = 35, external matches excluded from ratings, best_of inference, score conversion.

`npm run build` must pass with strict TypeScript and lint.

**Manual:**
1. Public ladder, a profile and `/tv` in he and en while logged out. The network tab shows no email or auth fields.
2. OTP login with an admin-entered email links to the imported profile. A new email goes through self-signup.
3. Log a match with the "I won" / "[Opponent] won" buttons in Hebrew and English. Check the What-If preview, the remembered format and the WhatsApp link. Open that link logged out: after the code, you land on `/matches/[id]`.
4. Confirm, dispute and admin-resolve a match. Check that an overdue pending match counts in ratings before the cron runs.
5. Upload and remove your own photo. A non-owner (including an admin) is rejected.
6. Install the PWA (Android and iOS), turn push on in Settings, receive a push that opens the match, sign out, and confirm that device stops getting pushes. Merge a duplicate player and check the audit log entries.
7. Rating chart in Hebrew: time runs left to right. On the 1st of a month, highlights show "In progress".

## 15. Open items

- **Launch onboarding:** because only registered players can be in new matches (admins included), get the 35 imported players logged in before the first club night. **The club is collecting everyone's email** (it mostly has phone numbers today) into `data/legacy/roster.csv`. Rerunning the import fills them in, so each player links automatically on first login. Have a QR code to `/login` at the club.
- **Hebrew names:** Elan is filling `name_he` in `data/legacy/roster.csv`, and the import reads it.
- **DNS:** managed in **Wix** (nameservers `ns12/ns13.wixdns.net`). The main site is already on Vercel (`www` → `cname.vercel-dns.com`). The owner adds the `rank` CNAME and the Resend records once the accounts exist. If the apex is in another Vercel account, Vercel may also ask for a `_vercel` TXT verification record. Also add `_dmarc` TXT `v=DMARC1; p=none;`.
- **Accounts:** create the club Gmail, then Supabase, Vercel, Resend and GitHub with it.
- **Owner sign-off (2026-12-16):** OK to import players' names, photos and earlier match history. The club has a TV for `/tv`.

## 16. v2

Round-robin club-night generator · challenge system · doubles ladder · WhatsApp Business API bot.

Newer ideas are collected in [IDEAS.md](IDEAS.md).

---

## 17. Decision log (2026-12-16)

Decisions made while reviewing this plan, with the reasoning and consequences behind them. The sections above already follow them.

| # | Topic | Decision | Notes / consequences |
|---|---|---|---|
| 1 | Day-1 roster | **Chole club players + anyone who has played a Chole member** | 30 Chole (club `Chole`/`CHOLE`/`Cole`) + 5 opponents (Ben Behar, Tamir Hovav, Shai Lilintal, Tom Arie, Avraham Harazi) = **35 players**. 7 Chole players have no matches. |
| 2 | Day-1 ratings | **Replay the full imported match history with our own Glicko-2** | Ratings will differ slightly from the old numbers. Peak, W-L, history chart and H2H all come from the replay. No CL%-based seeding. |
| 3 | Matches vs. non-roster / abroad players | **Excluded from ratings**; shown on profiles as "external" | Only matches where both players are on the roster count (Chole-vs-Chole alone is 140 matches). |
| 4 | Starting rating | **Everyone starts at 1500** | The old hand-set starting ratings (800/1000/1200 etc.) are ignored. Weak players will rate high until they've played a few matches (see #5). |
| 5 | Rating reliability display | **"Provisional" tag, ranked below established players** until ~5 rated matches | No CL%. |
| 6 | Inactivity | **Rating unchanged; uncertainty (RD) grows with time** (standard Glicko) | After 60 days without a match: moved to an "Inactive" ladder section, returns automatically on next match. |
| 7 | Default match format | **Remembers each player's last format**; first-time default Best-of-5 | Imported history: 109 Bo3, 121 Bo5. |
| 8 | Game points | **Optional** | The set score is enough to submit. |
| 9 | Opponent eligibility | **You can only log a match against a registered (signed-in) player** | So the "unclaimed opponent can't dispute" problem goes away. **Applies to admins too:** admin match entry is also limited to registered players. Imported players must log in before they can play new rated matches. |
| 10 | Onboarding imported players | **Admin enters the email; the player logs in with a 6-digit code and is auto-linked** | No invite tokens or claim page. |
| 11 | Unknown email logs in | **Instant self-signup**: they create a profile and are on the ladder immediately (1500, provisional) | Needs an admin **merge** tool (an imported player signs up with a different email) and **deactivate** (strangers or test accounts). |
| 12 | Admins | **Elan is the first admin; admins must be players** | `players.role = 'player' \| 'admin'`. Admins promote or demote others in the app. The last admin can't demote themself. |
| 13 | v1 scope | **Everything**: What-If + H2H, `/tv`, monthly highlights & badges, **Web Push** | Push needs a service worker, VAPID keys, a `push_subscriptions` table and an iOS "Add to Home Screen" prompt. |
| 14 | Email / DNS | **Domain owner will add Resend records** (SPF/DKIM TXT + MX) besides the `rank` CNAME | Supabase Auth uses custom SMTP via Resend. OTP template shows the 6-digit code `{{ .Token }}`, not a magic link. |
| 15 | Avatars | **Only players can change their own photo** | Imported photos (24, mostly 640×640) are used until replaced. Admins **can't** remove a photo. |
| 16 | Manual rating adjustments in the old records | **Ignored: pure replay of match results** | Several ratings were cut by hand on 2026-11-10 (e.g. Hillel 1814→1491, Ben Behar 1752→1490). Our ladder ignores this, so Day 1 is Hillel ≈2042, Ben ≈1820, Dan ≈1645 (from the local simulation in `data/legacy/`). |
| 17 | UI library | **shadcn/ui** (Radix + Tailwind) | Recharts, TanStack Table, Drawer, InputOTP, Sonner. Copied components get RTL-safe logical classes. Alternatives considered: Mantine, HeroUI, React Aria, MUI, Chakra, Ant Design, DaisyUI, Radix Themes. |
| 18 | Admin tooling | **Built in-app, no admin framework** | Admin actions reuse the app's server actions, validation and audit log. Supabase Studio is developer-only, with a "Refresh ratings" button for after raw edits. |
| 19 | Merge when both profiles have logins | **Refuse the merge** | The realistic case (self-signup merged into an imported profile) always has one login. Two logins means two real accounts, which an admin should sort out by hand. |
| 20 | Provisional players in awards and peak | **Most Improved only for players established at the start of the month; peak counts from the 5th rated match** | Prevents a newcomer's early swings from sweeping Most Improved or setting a permanent peak. |
| 21 | Audit-log atomicity | **Accept two writes for v1; only `merge_players` is a SQL function** | A rarely-missing audit row is tolerable. Revisit if admin actions grow. |
| 22 | Fixes adopted from the external review (pass 1) | Clock-free cached replay + per-request `withNow()` + 5 min expiry; `after()` finalize; atomic auto-confirm; `CRON_SECRET`; `getUser()` not `getSession()`; email normalization and lock-after-link; deactivated guard everywhere; bucket limits and upsert; `UNIQUE (player_id, legacy_result_id)`; push-only service worker; `DirectionProvider`; `/tv` refresh and Wake Lock; `preferred_lang` for push | See §3, §4, §5, §7, §8, §10, §11. |
| 23 | Same-day rematches | **Duplicate check is a soft warning** ("Confirm theirs" / "Log as another match") | 15 pairs in the imported history played 2–3 matches on one day. |
| 24 | Fixes adopted from the external review (pass 2) | "I won" / "[Opponent] won" score buttons; `/matches/[id]` deep link + `?next=` (same-site only); Settings drawer (names, push toggle, sign out removes the device's push); `/welcome` merge hint + admin push on self-signup; 60 s resend + "Change email"; status-guarded pending actions + re-confirm push on edit; no future dates; deactivated players stay in the replay; merge moves `submitted_by`, re-points chains, keeps admin role and falls back to the source photo; Recharts forced LTR; deterministic tie-breakers; "In progress" empty highlights | See §5, §7, §9, §10, §11, §14. |
| 25 | Cancelling a pending match | **Soft-cancel: `status='cancelled'`, row kept** | The match page can say "cancelled by <name>" instead of a 404. Excluded from the replay, the feed and the duplicate warning. |
| 26 | Dispute reason visibility | **Only the two players and admins** | Match pages are public. |
| 27 | Import rerun behavior | **Insert-only** (`ON CONFLICT DO NOTHING` everywhere; photos only for newly inserted players) | Never overwrites live edits, voids or photo removals. Broader than the review's column list. |
| 28 | Fixes adopted from the external review (pass 3) | Interrupted-signup redirect with `next`; match-page states (logged out, disputed, cancelled, voided, not found); bilingual search and name fallback; avatar path reset after merge; uncached overdue query in `withNow()`; award guards (gain above 0, at least 1 match, no deactivated players) | See §3, §6, §7, §8, §9, §11, §14. |
| 29 | Initial admins | **Elan Perach and Hillel Isaacs** | Both bootstrapped via `BOOTSTRAP_ADMIN_EMAILS`. |
| 30 | Brand | **Reuse cholesport.co.il's theme tokens, Rubik font, logo and icons** (`brand/`) | The club site is shadcn-style too, so the tokens drop straight into the theme. Replaces Heebo + Inter. |
| 31 | Hosting accounts | **A new dedicated club Gmail** owns Supabase, Vercel, Resend and GitHub | The app doesn't depend on any one person. |
| 32 | Linking imported players | **Keep admin-entered emails (#10); the club collects everyone's email** | No self-claim. Emails go into `data/legacy/roster.csv`, and the import fills empty fields only. |
| 33 | Phone numbers | **Required from players, private** (`players.phone`, E.164; nullable, since admins can add a player without one) | Set in `/welcome`, `/hello` (first login of an imported player with no phone), Settings, the admin panel or `roster.csv`. Used only for direct `wa.me/<phone>` match links. Never on public pages. |
| 34 | Friendlier and faster (2026-12-17) | **Confirm from the notification; home-screen shortcuts; "your rank moved" card; rivalries; first-login welcome; TV club night mode; notifications after the response** | "Match logged" and "match edited" pushes carry Confirm / View buttons: `public/sw.js` POSTs `/api/matches/[id]/confirm` (same-origin only, same checks as the action; iPhone shows no buttons). The manifest has Log / Matches / Profile shortcuts. The rank card compares a snapshot kept in `localStorage` with the ladder now and shows once per change (ladder, matches, match page). Profiles show Nemesis / Favorite opponent / Most played (`src/lib/rating/rivals.ts`). An imported player's first login lands on `/hello` with their history. `/tv` shows today's matches (pending too) and the day's biggest gain on a day with matches. Server actions send push and email in `after()`. |
| 35 | Performance check (2026-12-17) | **Lighthouse, mobile, on production** | Ladder 99, matches 100, TV 99. Profile 83–91, with 3.0 s LCP: its photo was lazy-loaded. Now eager with high priority, the Storage origin is preconnected, and the Recharts chart loads after the page. |
| 36 | Game night (2026-12-17) | **`/today` (phone) and `/tv/today` (club TV) for one calendar day** | The day's table (W-L including pending matches, rating change from counted ones only), awards (biggest gain, upset of the day by rating gap, most matches with at least 2) and every match of the day. `/today?d=YYYY-MM-DD` steps back through earlier days. The ladder links to it on days with matches; `/tv/today` refreshes every 30 s. Logic in `src/lib/rating/day.ts`. |
