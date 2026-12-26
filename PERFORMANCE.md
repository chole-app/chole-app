# Chole Rank — Performance Optimization Plan

Finalized, implementation-ready plan reconciling the initial performance audit with Claude's review (2026-12-20). Ordered by user-perceived impact vs. risk—prioritizing **phone ↔ `fra1` round trips** (60–100 ms) over Frankfurt-local DB/CPU micro-optimizations.

## Context & Constraints

- **Stack**: Next.js `16.5.2` (`cacheComponents: true`, `partialPrefetching: true`), React `19.3.1`, Supabase (Frankfurt, `eu-central-1`), Vercel Hobby (`fra1` region configured in `vercel.json`).
- **Users & scale**: Primarily phones in Israel (~60–100 ms RTT to `fra1`), ~35–50 club players growing across seasons (230 legacy matches imported).
- **Important**: Per `AGENTS.md`, verify Next.js `16.5` caching/prefetching/mutation APIs against `node_modules/next/dist/docs/` before modifying code.
- **Already done**: Region placement (`fra1`) and initial parallel `Promise.all` fetches (`a9217fe`).

## Execution Order

**Follow-up completed (2026-12-20, post-review):**
- **`main` (`b3d37a8`, `d3a2fef`, pushed to `origin/main`):**
  - `RatingChart` mobile touch fix (`src/components/rating-chart.tsx`): first touch tap shows the tooltip without navigating, dragging (>8 px) scrubs without triggering navigation, tapping the active point or the tooltip card (`<AppLink>`) opens the match, opponent line truncates cleanly (`max-w-[200px]`).
  - Prefix English internal links directly (`src/components/app-link.tsx`, `src/lib/site.ts` idempotent `stripLocale`/`localizedPath` + `tests/site.test.ts`, all 21 `<Link>` files and `router.push()` sites), keeping Hebrew unprefixed. Fixes the `/en` optimistic-routing `/[lang]` collision on both `main` and Step 6 without `unstable_paramMatching`.
  - Stable `key={id}` on `BottomNav` items (`src/components/bottom-nav.tsx`).
  - Committed `.claude/launch.json` (`b3d37a8`).
  - Verified production migrations with `npx supabase db push --remote --dry-run` / `migration list --remote`: `20261220000004_rating_version.sql` is already applied in production.
- **`perf/app-shell` (`ebe91f2`, rebased onto `main`, unmerged & unpushed):**
  - Removed `unstable_paramMatching` from `src/app/[lang]/layout.tsx` (superseded by `AppLink` `/en/...` prefixing).
  - Fixed overdue-match disappearance in `src/app/[lang]/(app)/matches/page.tsx`: `splitOpen()` now filters by `!counted.has(m.id)` against the cached feed instead of `Date.parse(m.autoConfirmAt) > now`.
  - Switched `getSharedRatings()` and `getTodayMatchCount()` to `"use cache: remote"` in `src/server/queries.ts` for cross-instance consistency on Vercel. Verified `/he` (29.3 KB), `/en` (29.1 KB), `/he/matches` (90.2 KB), and `/en/matches` (89.8 KB) remain `PARTIALLY_STATIC` with real shell HTML.

**Progress (2026-12-20):** Step 1 done (`19b24da`). Step 2 done (next commit): bottom-nav Profile links straight to `/players/{id}`; the badge is a `head: true` count (`countAwaitingMe`); `getOpenMatchesFor` is wrapped in `cache()`; cached `getClubRules()` (`/how-it-works` is now fully prerendered); `getToday()` lets `/` and `/tv` start today's query together with the ladder; `/log` reads ratings while the login is checked. `/matches/[id]` (`opponentPhone`, metadata) was left alone: it's a server-side gain only, and the phone guard matters more.

Step 3 done (next commit): migration `20261220000004_rating_version.sql` adds a one-row `rating_version` table bumped by triggers only for confirmed-match changes and public player columns (a dedicated table rather than `club_settings.updated_at`, so that column keeps its meaning); `rating_state()` reads it plus `club_settings.updated_at`. `loadSnapshot()` reuses the version it was given (still read *before* the tables when it isn't, so the order stays safe). The `after()` auto-finalize calls `revalidateTag("ratings", { expire: 0 })` (allowed in `after()`: Next only forbids it during render). DB test: `tests/db/rating-version.test.ts`. Verified locally: an auto-confirm refreshes the cache (next requests hit), and pending matches / profile prefs no longer cause misses. **Production needs the migration applied** (`supabase db push`); the code also works without it, so the order doesn't matter.

Step 5 done (next commit): `recharts` removed; `RatingChart` is a server-rendered SVG (monotone line, dashed grid, HTML dots and tooltip, hover/drag shows a point, tap opens the match, 4 date labels so Hebrew fits a phone). `AvatarCropDialog` is loaded only when a photo is picked. **`InstallPrompt` deliberately not lazy-loaded**: it catches Android's `beforeinstallprompt` at module load (it can fire before hydration), and a lazy chunk would miss it; `sonner` is in the root chunk anyway via `<Toaster>`, so the gain was small. Logo/QR trims skipped (tiny). Step 4 done, no code change: production signs with an asymmetric ECC (P-256) key (checked in the dashboard 2026-12-20), so `getClaims()` verifies locally and never falls back to `/auth/v1/user`. The old HS256 secret only verifies older tokens. The app uses the new publishable/secret API keys, not the legacy `anon`/`service_role` ones. The prefetch skip is dropped per review round 2.

Step 6 built on branch `perf/app-shell` (commit `d6349ea`), **on hold, not merged** (see "Step 6 status" below): Ladder and the Matches feed read `getSharedRatings()` (one cached snapshot for everyone, stale/revalidate 300 s, expire 1 h), so they are in the App Shell (`/he`, `/en`, `/[lang]/matches` PARTIALLY_STATIC). Your own ladder row is highlighted by a `<style>` from the layout (`MeHighlight`), not in the cached list; your open matches stream in above the feed. `RatingsSync` (a hidden Suspense child on both pages) compares `rating_state()` with the cached version and, in `after()`, finalizes overdue matches and calls `revalidateTag("ratings", {expire: 0})`. Match actions use `updateTag("pending")` instead of `refresh()`. **Extra bug found and fixed on the branch:** after any `/en/...` page load, Next's optimistic routing learned the pattern `/[lang]` and predicted `/matches`, `/log`, `/admin`, `/how-it-works` as `lang=matches` etc.; their prefetches 404'd (prod: 200 with 0 B), so every English tab switch waited for the server (measured on chole.club: 2054 ms English vs 40 ms Hebrew). Fixed with `export const unstable_paramMatching = { lang: "not-found" }` on `[lang]/layout.tsx` (unstable API; `dynamicParams = false` is not allowed with Cache Components); it marks the param closed, which turns off route prediction for it. Unknown languages still 404. Measured on a local production build, with 1.5 s added to every non-prefetch request: Ladder, Matches, Log, How-it-works switches 24–72 ms (before: 1633 ms); Profile 1675 ms (per-URL page, not in the shared shell, as expected). Freshness checked locally: logged match shows at once on Matches and in the Ladder's today count; a raw SQL confirm and a raw SQL void both showed on the first tab switch back to Ladder; an overdue pending match was auto-confirmed (`auto_24h`) and shown on the first switch. Trade-off: other users' phones may show the ladder up to 5 min old from the router cache until their next view runs `RatingsSync`. Not yet tested: dispute/cancel/edit through the UI, profile edit, club setting change, and behaviour across Vercel instances (needs a preview deploy).

| Step | Change | Primary Files | Main Win |
| --- | --- | --- | --- |
| **1** | Drop redundant `router.refresh()`, parallelize avatar uploads, defer non-critical writes | `match-actions.tsx`, `settings-sheet.tsx`, `admin-matches.tsx`, `admin-client.tsx`, `settings-form.tsx`, `src/server/actions/match.ts`, `src/server/actions/prefs.ts` | Saves a full phone ↔ `fra1` round trip per action; collapses upload waterfall |
| **2** | Remove `/me` redirect hop, badge over-fetching, duplicate `getOpenMatchesFor()`, and oversized settings reads | `layout.tsx`, `bottom-nav.tsx`, `page.tsx`, `tv/page.tsx`, `queries.ts`, `how-it-works/page.tsx`, `admin/settings/page.tsx`, `log/page.tsx` | Removes a 2-hop redirect on Profile tab, trims every-page DB read, makes `/how-it-works` static |
| **3** | Fix `cachedSnapshot()` / `rating_state()` cache-busting bug | New SQL migration, `src/server/queries.ts`, DB test | Restores snapshot cache correctness & eliminates double `rateState()` on miss |
| **4** | Confirm asymmetric JWT signing keys & skip `getClaims()` on prefetches | Supabase Dashboard, `src/proxy.ts` | Prevents hidden `/auth/v1/user` HTTP round trips if legacy `HS256` is active |
| **5** | Trim mobile JS (replace `recharts`, lazy-load `InstallPrompt` & `AvatarCropDialog`) | `rating-chart.tsx`, `layout.tsx`, `settings-sheet.tsx` | Cuts ~108 KB gz on `/players/[id]` and removes blank chart flash |
| **6** | Unlock App Shell & Client Router Cache (own PR, behind thorough freshness tests) | `queries.ts`, `page.tsx`, `today/page.tsx`, `matches/page.tsx`, `players/[id]/page.tsx`, `matches/[id]/page.tsx`, `DEPLOY.md` | Makes tab switches and Back navigations instant instead of flashing `<PageLoader />` |

---

## Step 6 status (Claude, 2026-12-20)

**Decision: Step 6's shared cache is on hold.** It works locally, but for an 18-player club it adds a lot of moving parts for a small gain:
- a hidden version check on every view (`RatingsSync`);
- a separate style for highlighting your own row (`MeHighlight`);
- a split Matches page;
- other players can see a ladder up to 5 minutes old;
- unverified behaviour across Vercel instances, because the "use cache" store may be per-instance.

Without it, a tab switch shows the heading and a spinner at once, and the content follows when the server answers. Next: time that spinner on chole.club on a phone. Under about 0.5 s, drop Step 6. Well over 1 s, finish it (remaining tests: dispute/cancel/edit through the UI, profile edit, club setting, a Vercel preview across instances). The branch is kept and has not been pushed.

**The `unstable_paramMatching` fix was NOT shipped on its own.** I tested it alone on main with a local production build, signed in, with 1.5 s added to every non-prefetch request:
- **main as it is:** every English switch was instant (Matches 26 ms, Ladder 34, Matches again 33, Log 33). Hebrew was instant too (38 ms).
- **main plus the fix:** worse. The first switch to Matches and the switch back to Ladder took about 1,570 ms; the second switch to Matches took 22 ms; Log 24 ms.

So the route-prediction 404s only happen with the Step 6 page structure, and the fix belongs with Step 6 only. Main is unchanged, and nothing was pushed or deployed.

**Resolved by antigravity (`d3a2fef`, live):** English internal links now carry `/en/...` (`AppLink`, `localizedPath`), so the router no longer guesses `/matches` as a language. Re-measured on chole.club, logged out, opened at `/en`: Matches 34 ms, Ladder 43 ms, How-it-works 71 ms (before: 2,054 ms). The `unstable_paramMatching` setting is no longer needed, and antigravity dropped it from the branch, which now uses `"use cache: remote"` for the shared snapshot.

## Review round 2 (Claude, 2026-12-20)

The plan is in good shape. I checked the new doc references: `after.md:68-70` (cookies allowed in `after()` for Server Functions), `caching.md:358-366` (`new Date()` inside `"use cache"`) and `caching.md:597-605` (where cached content is stored). The order and what was dropped match my first review. Remaining points:

1. ~~**Step 1 `setLang`: NULL bug in the conditional update.**~~ *Withdrawn: `players.preferred_lang` is `NOT NULL`, so `<>` / `.neq` is correct.* (Implemented in Step 1. `getAuthUser()` runs before `after()` because it calls `connection()`, which `after()` doesn't allow.)
2. **Step 4 #2: skipping `getClaims()` on prefetches is riskier than I said in round 1. I'm correcting my earlier note.** The proxy's `getClaims()` is what **refreshes an expired access token and writes the new cookies**. Server Components can't set cookies. If a prefetch skips the proxy refresh while the token is expired, `getAuthUser()` in that render may see no valid user. That would produce a logged-out RSC payload that the client router then caches and shows on click. Either:
   - drop this item (the gain is small once asymmetric keys make `getClaims()` local), or
   - skip only when the access-token cookie's `exp` is comfortably in the future. That means parsing `exp` after all, which is what "Explicitly dropped" currently rules out.

   I'd drop it and keep only #1 (the JWT key check).
3. **Step 6b: "plain `use cache` App Shell outputs … invalidated globally by `updateTag`/`revalidateTag`".** `caching.md:597-605` says prerendered output lives in durable storage behind the CDN. It does **not** say tag invalidation is global there, and it says the default shared store is **per-instance, in-memory**. So `cachedSnapshot` re-reads during ISR regeneration still go through the per-instance store unless it is `"use cache: remote"`. Treat "global invalidation" as unverified. Check it in `use-cache.md` § Runtime caching considerations and in `use-cache-remote.md` before relying on it, as the plan already says to do for `remote`.
4. **Step 6b: overdue auto-confirm piggybacking on `NavWithBadge`** only runs for signed-in visitors. That's fine (players are signed in, and the daily cron backs it up). Note that a logged-out visitor or the TV could show a just-overdue match as unrated until a signed-in page load finalizes it. Consider also triggering the check from the TV's 30 s poll.
5. **Step 3 triggers: small points.**
   - Bumping `club_settings.updated_at` from `players`/`matches` triggers makes that column mean "ratings version" rather than "settings last changed". That's fine if nothing displays it (nothing in `src/` reads it today), but a dedicated `ratings_version timestamptz` column on `club_settings` would be clearer and costs nothing.
   - Every row the merge (`init.sql:155`, voids and rewrites) or a bulk import touches will update the single `club_settings` row. That's harmless at this scale but serializes concurrent writers. If it ever matters, use a statement-level trigger (`FOR EACH STATEMENT`) with transition tables.
   - In the `matches` trigger, `OLD` is NULL on INSERT and `NEW` is NULL on DELETE. Write the condition as `(TG_OP <> 'INSERT' AND old.status = 'confirmed') OR (TG_OP <> 'DELETE' AND new.status = 'confirmed')` to be explicit.
   - For `players`, the column list in the plan matches `PLAYER_COLUMNS` (`queries.ts:44-45`) exactly. `role` is not in it, so `adminSetRole` correctly won't bump the version. Don't add private columns like `text_size`, `preferred_lang`, `email*`, `last_best_of`.
6. **Step 1 `refresh()` on dispute/cancel/edit:** still needed after Step 3, because the match page and badge read uncached data. Good as written.

No further concerns. Steps 1, 2 and 5 are ready to implement now. Fix points 1–2 before Step 1 and Step 4, and point 3 before Step 6.

---

## Step 1 — Mutation Round Trips & Uploads

Best gain for the effort: cheap, low-risk, and removes full phone ↔ `fra1` round trips.

### Remove Redundant `router.refresh()` Calls
In Next.js `16.5`, calling `updateTag()` inside a Server Action already re-renders the current route and streams the updated RSC payload in the action response (`node_modules/next/dist/docs/app/api-reference/functions/updateTag.md`). Calling `router.refresh()` immediately after triggers a **second full RSC round trip**:
- `src/app/[lang]/(app)/matches/[id]/match-actions.tsx:163,252,287,330`
- `src/app/[lang]/(app)/players/[id]/settings-sheet.tsx:108,157,168`
- `src/app/[lang]/(app)/admin/admin-matches.tsx:58`
- `src/app/[lang]/(app)/admin/admin-client.tsx:77,590,946`
- `src/app/[lang]/(app)/admin/settings/settings-form.tsx:43`

**Changes**:
- Remove `router.refresh()` on the **happy path** after actions that call `updateTag("ratings")`.
- **Keep `router.refresh()` on `!r.ok` error/conflict branches** (e.g., `already_updated` in `match-actions.tsx:158-164`) so stale UI still refreshes when another player or admin beat the user to it.
- For actions that do *not* call `updateTag("ratings")` (`disputeMatch`, `cancelMatch`, `editMatch`, `adminSetRole`), call `refresh()` from `next/cache` inside the Server Action and drop the happy-path client `router.refresh()`.
- Audit each call site for client state that relied on the refresh (e.g., dialogs closing and expecting updated props) and test each flow manually.

### Parallelize Avatar Uploads
`src/app/[lang]/(app)/players/[id]/settings-sheet.tsx:138-161` currently runs 7–8 sequential steps:
`toOriginalWebp` → `avatarUploadUrl("original")` → `PUT original` → `toAvatarWebp` → `avatarUploadUrl()` → `PUT avatar` → `avatarCommit()` → `router.refresh()`.

**Changes**: Mint both signed upload URLs in a single Server Action, run both image encodes and `PUT` uploads in parallel via `Promise.all`, then call `avatarCommit()` (no trailing `router.refresh()`).

### Defer Non-Critical Preference Writes
- `logMatch` (`src/server/actions/match.ts:104`): move the `players.last_best_of` update into `after()`.
- `setLang` (`src/server/actions/prefs.ts:9-14`): call `getAuthUser()` before `after()` (note `node_modules/next/dist/docs/app/api-reference/functions/after.md:68-70` allows `cookies()`/`headers()` in `after()` for Server Actions too), and run a single conditional `UPDATE players SET preferred_lang = $1 WHERE auth_user_id = $2 AND preferred_lang <> $1` inside `after()`—skipping `getMe()`'s `SELECT` altogether.

---

## Step 2 — Route Waterfalls, `/me` Hop, and Query Trims

1. **Bottom-nav `/me` 2-hop redirect**: `NavWithBadge` (`src/app/[lang]/(app)/layout.tsx:34-40`) already fetches `me`, yet `BottomNav` (`src/components/bottom-nav.tsx:22`) links to `/me`, which triggers `proxy.ts` + `requirePlayerPage("/me")` (`src/app/[lang]/(app)/me/page.tsx:14-17`) just to redirect to `/players/${me.id}`. Pass `meId={me?.id}` to `BottomNav` and link straight to `/players/${me.id}`. Keep `/me` working for external links/bookmarks.
2. **Badge over-fetching & duplicate `getOpenMatchesFor(me.id)`**:
   - Wrap `getOpenMatchesFor` (`src/server/queries.ts:218-226`) in `React.cache()` so `/matches` does not run the exact same query twice in parallel (`layout.tsx:37` and `matches/page.tsx:44`).
   - Use a lightweight `{ count: "exact", head: true }` query for `NavWithBadge` instead of fetching all 15 columns (including `game_scores` JSONB) on every page just to count matches waiting on my confirmation.
3. **Add cached `getClubRules()`**:
   - `RuleLive` (`src/app/[lang]/(app)/how-it-works/page.tsx:92-95`) and `AdminSettingsPage` (`src/app/[lang]/(app)/admin/settings/page.tsx:8`) call full `getRatings()` solely for 5 `club_settings` numbers. Replace with a tiny cached `getClubRules()` (`"use cache"`, `cacheTag("ratings")` or a dedicated `"club-settings"` tag) so `/how-it-works` is 100% static.
4. **`/` and `/tv` parallel `clubToday()`**:
   - `src/app/[lang]/(app)/page.tsx:35-36` and `src/app/[lang]/tv/page.tsx:46-47` chain `ladderP.then((d) => getDay(d.today))` even though `clubToday()` is synchronous. Start `getPendingOn(clubToday())` in parallel; on `/` fetch only the pending count (`head: true`) + filter `r.rated` (low server-side win, simple cleanup).
5. **`/log` auth + public ratings in parallel**:
   - `Logger` (`src/app/[lang]/(app)/log/page.tsx:25-26`) awaits `requirePlayerPage("/log")` before calling `getRatings()`. Start the public `getRatings()` read in parallel with the guard.
   - **Guardrails**: Never start admin-only reads before `requireAdminPage` passes. Keep `opponentPhone` (`src/app/[lang]/(app)/matches/[id]/page.tsx:83`) strictly gated behind `canRemind` (pending-match submitters only)—skip parallelizing it if doing so would widen access.

---

## Step 3 — Fix `cachedSnapshot()` / `rating_state()` Cache-Busting Bug

Primarily a correctness and cleanliness fix (server-side Frankfurt queries are ~10–25 ms each, less impactful than phone round trips).

### Root Cause
1. `players_touch` and `matches_touch` (`supabase/migrations/20261216000001_versioning.sql:19-22`) bump `updated_at` on *every* update, and `rating_state()` (`supabase/migrations/20261219000000_club_settings.sql:19-35`) computes `version` from `max(updated_at)` across `players`, `matches`, and `club_settings`.
2. Writes that bump those timestamps without calling `updateTag("ratings")`:
   - `logMatch` (pending insert + `last_best_of`), `editMatch`, `cancelMatch`, `disputeMatch` (`src/server/actions/match.ts:86-186`)
   - `setLang` (`src/server/actions/prefs.ts:13`)
   - `setTextSize`, `setEmailNotifications`, `setAdminEmails` (`src/server/actions/profile.ts:103-130`)
   - `adminSetRole` (`src/server/actions/admin.ts:277`)
   - `warnInactive` (`src/server/inactivity.ts:29`)
   - `getRatings()`'s `after()` auto-finalize hook (`src/server/queries.ts:161-164`) calls `finalizeOverdue()` without `revalidateTag("ratings", { expire: 0 })`
3. When `cached.version !== state.version` (`src/server/queries.ts:155`), every request falls into `loadSnapshot()` (`src/server/queries.ts:106-128`), which calls `rateState()` a **second time** (`queries.ts:107`) before running the 3 table reads—and never repopulates the cache until `revalidate: 300`.

### Fix
*(Note: Using `max(updated_at) WHERE status = 'confirmed'` is **insufficient** because voiding or deleting a confirmed match would not change `max(updated_at)` of the remaining confirmed rows.)*

- Add a migration with `AFTER INSERT OR UPDATE OR DELETE` triggers that bump `club_settings.updated_at = clock_timestamp()` (single-row PK update) only for rating-relevant mutations:
  - On `matches`: only when `old.status = 'confirmed' OR new.status = 'confirmed'` (covers insert as confirmed, confirm, void, unvoid, edit confirmed, delete confirmed; ignores pending inserts/edits/cancels/disputes).
  - On `players`: on `INSERT`/`DELETE`, or on `UPDATE` when any public column in `PLAYER_COLUMNS` changes (`display_name`, `display_name_he`, `avatar_path`, `avatar_version`, `status`, `auth_user_id`, `merged_into`). Double-check the list against `PLAYER_COLUMNS` / `toPublicPlayer`.
  - Keep `club_settings_touch` so settings changes still bump it.
- Simplify `rating_state()` to read `club_settings.updated_at` (single PK read) + overdue pending IDs.
- Call `revalidateTag("ratings", { expire: 0 })` inside `src/server/queries.ts:161-164`'s `after()` hook when `finalizeOverdue() > 0`.
- Pass `state.version` into `loadSnapshot()` (never call `rateState()` twice).
- Add a DB test verifying the version stays unchanged for pending insert, `setTextSize`, and `setLang`, and bumps for confirm, void, unvoid, and profile name edit.

---

## Step 4 — Auth Check & Prefetch Guard

1. **Check JWT signing keys (1-minute dashboard check)**: In `node_modules/@supabase/auth-js/dist/module/GoTrueClient.js:5596-5617`, `getClaims()` verifies locally via WebCrypto only for asymmetric JWTs (`ES256`/`RS256` with `kid`; JWKS cached globally in memory). If the production project uses legacy symmetric `HS256`, `getClaims()` silently falls back to `getUser(token)` over HTTP—adding **two** Supabase Auth round trips per navigation (`proxy.ts` + `getAuthUser()`). Check **Supabase Dashboard → Project Settings → JWT Keys** and migrate to asymmetric keys if still on `HS256`.
2. **Skip `getClaims()` on prefetches in `src/proxy.ts:42`**: `proxy.ts` matches `<Link>` prefetch requests, and does not perform authorization. Skip `getClaims()` when `next-router-prefetch` or `purpose: prefetch` headers are present.

**Explicitly dropped**:
- **Do not** cache `getMe()` in `src/server/auth.ts` (saves one ~2 ms lookup while adding invalidation risk for role, deactivation, and merge).
- **Do not** add custom JWT `exp` parsing in `proxy.ts` (`getClaims()` already refreshes only when needed and verifies locally once asymmetric keys are active).

---

## Step 5 — Mobile JS Trims

Measured baseline from `.next`:
- `/he` initial JS: **710.7 KB raw (224.6 KB gzip)** across 13 chunks (CSS: 96.8 KB raw / 15.9 KB gzip).
- `recharts` chunk (`11uq591yaummk.js`): **388.0 KB raw (108.4 KB gzip)** on `/players/[id]`.

**Changes**:
1. **Replace `recharts` (`src/components/rating-chart.tsx`)**: It renders a single polyline with axes and a tap/hover tooltip. Replace with a lightweight (~100-line) custom SVG chart rendered directly in SSR HTML (eliminates **108 KB gz** and the blank `h-56` flash). Preserve tap/hover tooltips, RTL/Hebrew behavior, and axis labels; test on a phone.
2. **Lazy-load rarely shown client UI**:
   - Dynamically import `InstallPrompt` (`src/components/install-prompt.tsx`; waits 2.5 s and no-ops when installed/snoozed, yet pulls icons, `sonner`, and push helpers into the root layout chunk).
   - Dynamically import `AvatarCropDialog` inside `SettingsSheet` (`src/app/[lang]/(app)/players/[id]/settings-sheet.tsx`).
3. **Optional small trims**: Convert `public/logo.png` (18 KB) to SVG/WebP (~2 KB); memoize the constant TV QR SVG at module scope in `src/app/[lang]/tv/page.tsx:23` and `src/app/[lang]/tv/today/page.tsx:21`.

---

## Step 6 — Unlock App Shell & Client Router Cache (Dedicated Change)

Highest perceived-speed win for tab switches and Back navigations, and also the highest correctness risk—ship as its **own PR** after Steps 1–5 land, behind thorough freshness tests.

### Root Cause
In `.next/prerender-manifest.json`, `/`, `/matches`, `/today`, `/players/[id]`, and `/matches/[id]` only prerender the header and `<PageLoader />` because:
1. `getRatings()` calls `await connection()` (`src/server/queries.ts:153`).
2. `cachedSnapshot()` uses `stale: 60` (`src/server/queries.ts:134`). Next.js `16.5` requires `stale >= 300` (5 min) for App Shell inclusion and client router reuse (`cacheLife.md:270-272`).
3. `getMe()` is awaited inside public `<Suspense>` boundaries (`page.tsx:36`, `today/page.tsx:32`, `matches/page.tsx:39-45`, `players/[id]/page.tsx:39`, `matches/[id]/page.tsx:68`).

### Sub-Step 6a — Decouple Per-User UI (can land first on its own)
- Highlight `meId` client-side via a small `MeProvider` fed from `AppLayout` so Ladder and Today tables are 100% shared across users.
- Split `Action required` / `Waiting` (`/matches`), `SettingsSheet` + `H2H / What-If` (`/players/[id]`), and action buttons (`/matches/[id]`) into their own `<Suspense>` boundaries so public content paints immediately.

### Sub-Step 6b — Remove `connection()` & Enable App Shell Caching
- **Keep `clubToday()` and `withNow()` *inside* `"use cache"`** (`cacheLife({ stale: 300, revalidate: 300, expire: 3600 })`):
  - Per `node_modules/next/dist/docs/app/getting-started/caching.md:358-366`, calling `new Date()` *inside* `"use cache"` is supported—all users share the cached date until revalidation. Moving `clubToday()` *outside* `"use cache"` triggers `blocking-prerender-current-time` and forces `io()`/`connection()`, which would kick the ladder back out of the App Shell and defeat Step 6.
  - Because `today` only flips at midnight Israel time (inactivity cutoff), `revalidate: 300` rolls over within ≤5 minutes of midnight.
- **Caching directives on Vercel (`caching.md:603-605`)**:
  - Plain `"use cache"` prerendered App Shell / ISR outputs are stored in Vercel's **global durable cache behind the CDN** and invalidated globally by `updateTag`/`revalidateTag`.
  - Use **`"use cache: remote"`** specifically for the shared runtime data function (`cachedSnapshot`) when called *outside* prerendered shells (e.g., `/log`, admin pages, or concurrent revalidations across instances). Confirm global tag invalidation semantics for `"use cache: remote"` in the Next/Vercel docs during implementation.
- **24h overdue auto-confirm without blocking the shell**:
  - Store `nextAutoConfirmAt` (`min(auto_confirm_at)` of `status = 'pending'` matches) inside the cached snapshot.
  - Keep a non-blocking dynamic check in a sibling `<Suspense fallback={null}>` (or piggyback on `NavWithBadge` + the daily cron) that checks `Date.now() >= nextAutoConfirmAt` and runs `finalizeOverdue()` + `revalidateTag("ratings", { expire: 0 })` inside `after()`.
- **Cache `ReplayResult` and `byId`** inside the snapshot (re-running `replay()` only when `overdue.length > 0`).
- **Studio edits**: Relying on tag invalidation means raw edits in Supabase Studio won't show until the Admin **Refresh ratings** button is clicked. Document this in `DEPLOY.md` and/or the admin UI.
- **Optional follow-up**: Once `/players/[id]`'s public subtree is cached, consider hover/pointer-triggered `<Link prefetch={true}>` on ladder/match rows (not unconditional `prefetch={true}`, which fires one server request per visible row).

---

## Deferred / Low-Priority Items

- **Trivial, do in passing**:
  - Wrap `getLadder()` (`src/server/queries.ts:188-191`) in `React.cache()` (`/` currently calls `withNow()` twice: `<RankMoved>` and `<Ladder>`).
  - Hoist `Intl.DateTimeFormat` in `src/components/match-row.tsx:12-17` (one formatter per locale, matching `src/lib/dates.ts:5-10`). Note: keep the `new Date().getUTCFullYear()` year-suffix check compatible with `"use cache"` if match rows are cached across year boundaries.
- **Defer until data grows or profiling justifies them**:
  - Partial Postgres indexes (`matches` open/pending, `external_results`) — Postgres scans ~230-row tables sequentially.
  - Single-pass `pastAwards()` rewrite using `result.deltas[h.matchId]` — runs in sub-millisecond time at current scale.
  - Splitting `he.ts` / `en.ts` client i18n bundles (~11 KB gz total, moderate refactor).
  - Converting `PlayerAvatar` islands to server-rendered (measure first).
  - TV version-polling endpoint (one wall screen on Wi-Fi).

---

## Verification Checklist

1. Run `npm test`, `npm run typecheck`, `npm run lint`, and `npm run build` (per `DEPLOY.md`).
2. **Step 1**: Verify mutations update UI immediately with no duplicate network RSC refresh, and that `!r.ok` / `already_updated` still refreshes stale views; test avatar upload & re-crop end to end.
3. **Step 2**: Confirm clicking bottom-nav Profile goes directly to `/players/{id}` (no `/me` redirect); confirm `/matches` runs `getOpenMatchesFor` once; confirm `/how-it-works` builds as fully static.
4. **Step 3**: Run the new DB trigger test covering pending insert, `setTextSize`, `setLang`, confirm, void, unvoid, and profile name edit; check logs to confirm idle reads hit the snapshot cache.
5. **Step 4**: Confirm JWT signing key type in Supabase dashboard and verify no `/auth/v1/user` calls happen on normal navigations.
6. **Step 5**: Compare `.next/static/chunks/` sizes before and after; test the custom SVG chart on a phone (tap tooltip, Hebrew RTL, axis labels).
7. **Step 6**: Inspect `.next/prerender-manifest.json` and `.next/server/app/he.html` to verify public routes include real App Shell content rather than only `<PageLoader />`; smoke-test write → read freshness (log/confirm/dispute/cancel match, edit profile, change club setting, overdue auto-confirm, Admin Refresh ratings button) across deployments/instances.
