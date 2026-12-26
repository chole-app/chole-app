# Chole Rank — Prioritized Bug-Fix Brief

Implementation-ready brief covering the 18 verified bugs found in the 2026-12-20 audit of `chole-rank`, ordered by severity and user impact.

## Context & Constraints

- **Baseline**: `main` at `d3a2fef` (deployed to `https://chole.club`).
- **Stack**: Next.js `16.5.2` (`cacheComponents: true`, `partialPrefetching: true`), React `19.3.1`, Supabase (`eu-central-1`), Vercel Hobby (`fra1`).
- **Important**: Per `AGENTS.md`, check `node_modules/next/dist/docs/` before modifying Next.js-specific APIs (routing, caching, `error.tsx`, `updateTag`/`refresh`).
- **Standard checks** after each batch:
  ```bash
  npm test
  npm run typecheck
  npm run lint
  npm run build
  ```
- **Local branch note**: `perf/app-shell` (`ebe91f2`) is unmerged and on hold; apply these fixes on `main` (or a new bugfix branch off `main`). Do not touch `PERFORMANCE.md` or `perf/app-shell`.

## Priority Summary

| # | Priority | Issue | Primary File(s) | Impact |
| --- | --- | --- | --- | --- |
| 1 | **P0** | Dispute notification URL 404s | `src/server/actions/match.ts` | Every admin dispute push & email link is broken |
| 2 | **P0** | PostgREST 1,000-row silent truncation in `loadSnapshot()` | `src/server/queries.ts`, `supabase/config.jsonc` | Silent data loss and corrupted ratings past 1,000 confirmed matches |
| 3 | **P0** | Overdue pending matches still editable/cancellable/disputable after 24 h | `src/server/match-confirm.ts`, `src/app/[lang]/(app)/matches/[id]/page.tsx` | Mutates an already-counted match without busting `ratings` cache |
| 4 | **P0** | Admin `unvoid` allows merged-away player; `adminEditMatch` allows `cancelled` | `src/server/actions/admin.ts` | Restores self-match with retired duplicate into `replay()`; edits cancelled matches |
| 5 | **P0** | Half-filled game scores silently save as `11-0` bagels | `src/components/score-fields.tsx` | Silent wrong match scores on accidental blank cell |
| 6 | **P0** | CSV formula injection & mangled international phones | `src/app/[lang]/(app)/admin/admin-client.tsx` | Excel/Sheets formula execution and corrupted `+` phone numbers |
| 7 | **P1** | Phone input wipes `059-725`, corrupts `050-5`, blocks foreign/landline, misaligns on desktop | `src/lib/contact.ts`, `src/components/contact-inputs.tsx`, `welcome-form.tsx` | Valid numbers cannot be typed; layout overlap at `>=768px` |
| 8 | **P1** | Welcome signup form wipes entered names on validation error | `src/app/[lang]/(app)/welcome/welcome-form.tsx` | Forces re-typing both names after fixing invalid phone |
| 9 | **P1** | Deactivated signed-in users bounce off `/login` & still receive web push | `src/app/[lang]/(app)/login/page.tsx`, `src/server/push.ts` | Trapped signed-in state; unwanted push notifications |
| 10 | **P1** | Hebrew-only profiles display their name twice | `src/app/[lang]/(app)/players/[id]/page.tsx` | Duplicate name in profile header |
| 11 | **P1** | `isIsoDate` accepts impossible dates (`2026-02-31`); stale draft dates not clamped | `src/lib/dates.ts`, `src/lib/log-draft.ts`, `src/app/[lang]/(app)/today/page.tsx`, `src/lib/i18n/index.ts` | Postgres `22008` `"unknown"` submit error; silent wrong `/today` date |
| 12 | **P1** | URL-synced filters/drafts go stale on same-route nav without params | `src/lib/url-state.ts` | Clicking nav link leaves stale filter, opponent, or `<details>` state |
| 13 | **P1** | Login form UX friction (OTP paste, typo button, blur layout shift) | `src/app/[lang]/(app)/login/login-form.tsx` | Drops pasted codes with spaces/dashes; extra click; button jumps on click |
| 14 | **P1** | Admin Players chip counts show `0` on valid mutually exclusive chips | `src/app/[lang]/(app)/admin/admin-client.tsx` | Misleading `0` counts on `"Missing …"` / `"Complete"` chips |
| 15 | **P2** | Avatar crop dialog edge cases (pinch `NaN`, 0×0 SVG, HEIC hang, wheel) | `src/components/avatar-crop-dialog.tsx` | Broken zoom state, hung blank modal, or unwanted modal scrolling |
| 16 | **P2** | `/today` can award `"Upset of the day (+0)"` | `src/lib/rating/day.ts`, `src/components/day-board.tsx` | Nonsensical `+0` upset badge on fractional rating gaps |
| 17 | **P2** | Share button swallows non-abort errors & unguarded clipboard write | `src/components/share-button.tsx` | Missing clipboard fallback on WebView/desktop errors; unhandled rejection |
| 18 | **P2** | Smaller auth, admin, query, email & error-boundary gaps | Multiple files (see #18) | Localized `/en/login` redirect, missing `error.tsx`, minor admin/email bugs |

## Recommended Batching

1. **Batch 1 — P0 (#1–#6)**: Broken links, silent data corruption, state-machine integrity, and CSV injection. Small, well-scoped fixes — ship first.
2. **Batch 2 — P1 (#7–#14)**: User-facing forms, validation, auth states, and URL-state sync.
3. **Batch 3 — P2 (#15–#18)**: Edge cases, polish, and resilience (`error.tsx` / `global-error.tsx`).

---

## P0 — High Severity (Broken Flows, Data Integrity, Security)

### 1. Dispute notifications 404
- **Location**: `src/server/actions/match.ts:151`
- **Root cause**: `disputeMatch` sends admins `url: "/admin/matches"`, which does not exist. The admin matches queue lives at `/admin`. Every dispute push notification and email CTA hits a 404.
- **Fix**: Change `url: "/admin/matches"` to `url: "/admin"`.
- **Tests**: Extend `tests/notifications.test.ts` (if dispute payload URL is tested via helper) or verify in the manual checklist.

### 2. PostgREST 1,000-row silent truncation in `loadSnapshot()`
- **Location**: `src/server/queries.ts:137`, `supabase/config.jsonc:20`
- **Root cause**: `db().from("matches").select(MATCH_COLUMNS).eq("status", "confirmed")` has no pagination or `ORDER BY`. PostgREST's default `max_rows` is `1000`. Once confirmed matches exceed 1,000, rows silently drop in arbitrary heap order and corrupt `replay()`. (The same latent cap applies to `players` if the club ever exceeds 1,000 players, though players are ~50.)
- **Fix**: Add a `fetchAllConfirmedMatches()` helper that paginates with deterministic ordering — `.order("id").range(from, from + 999)` — in a loop until a page returns fewer than 1,000 rows. Use it in `loadSnapshot()`.
- **Tests**: Add a unit or DB test (e.g., in `tests/db/server.test.ts`) verifying pagination concatenates pages deterministically without duplicates or truncation when a page boundary is crossed.

### 3. Overdue pending matches can still be cancelled, edited, or disputed after 24 h
- **Location**: `src/server/match-confirm.ts:24-28`, `src/app/[lang]/(app)/matches/[id]/page.tsx:96,178`
- **Root cause**: `getRatings()` counts pending matches with `auto_confirm_at <= now()`, and `matches/[id]/page.tsx` displays their rating deltas (`counted = true`). However, line 178 still renders `<PlayerMatchActions>`, and `updatePending()` only checks `.eq("status", "pending")` without checking `auto_confirm_at > now()`. Acting before `finalizeOverdue()` commits allows a player to cancel, edit, or dispute an already-counted match without calling `updateTag("ratings")`.
- **Fix**:
  1. In `src/app/[lang]/(app)/matches/[id]/page.tsx:178`, gate `<PlayerMatchActions>` on `m.status === "pending" && !counted && isPlayer && me.status === "active"`, and hide `remindUrl` / `Countdown` when `counted` is `true`.
  2. In `updatePending()` (`src/server/match-confirm.ts`), add `.gt("auto_confirm_at", new Date().toISOString())` for dispute, cancel, and edit (and for confirm, either apply the same guard or finalize via `auto_24h`).
- **Tests**: Add a DB test in `tests/db/server.test.ts` inserting a pending match with `auto_confirm_at` in the past and asserting `updatePending` refuses to dispute/cancel/edit it.

### 4. Admin `unvoid` allows restoring a match with a merged-away player; `adminEditMatch` allows `cancelled`
- **Location**: `src/server/actions/admin.ts:81,88-105,163-185`, `supabase/migrations/20261216000000_init.sql:155-161`
- **Root cause**:
  - `merge_players` voids matches between `source` and `target` without rewriting `player_a_id`/`player_b_id`. `adminMatchTransition("unvoid")` does not check `merged_into IS NULL` on both players, letting an admin restore a self-match involving a retired duplicate into `replay()`.
  - `adminEditMatch` does not reject `before.status === "cancelled"` on the server (only the UI hides Edit for cancelled matches).
- **Fix**:
  1. Before `unvoid` (and `resolve_confirm` / `force_confirm`), verify both `before.player_a_id` and `before.player_b_id` have `merged_into IS NULL`; otherwise throw `ActionError("not_allowed")`. Hide the Restore action in `AdminMatchActions` / `transitionsFor` when either player is merged.
  2. In `adminEditMatch`, throw `ActionError("not_allowed")` if `before.status === "cancelled"`.
- **Tests**: Extend `tests/db/merge.test.ts` (or `tests/db/server.test.ts`) to assert that `unvoid` on a match voided by `merge_players` is rejected, and `adminEditMatch` rejects a `cancelled` match.

### 5. Half-filled game scores silently fabricate `11-0` bagels
- **Location**: `src/components/score-fields.tsx:131-143,188-193`
- **Root cause**: `gamesFrom()` filters `filled = v.games.filter((g) => g.me !== "" || g.opp !== "")`, then maps each row via `{ a: Number(g.me || 0), b: Number(g.opp || 0) }`. Leaving one box empty (e.g., `11` vs `""`) produces `{ a: 11, b: 0 }`, which passes `isValidGame` and silently saves an `11-0` game.
- **Fix**:
  1. When `filled.length > 0`, require every game row in `filled` to have both `me !== ""` and `opp !== ""` (either pass `NaN` for blank cells so `validateGames` returns `"invalid_game_score"`, or return a distinct validation error before submit).
  2. While editing `score-fields.tsx:131-143`, add `aria-label` attributes to the numeric game inputs.
- **Tests**: Add cases to `tests/match-validation.test.ts` covering half-filled rows (`{ me: "11", opp: "" }`, `{ me: "", opp: "7" }`) to ensure they are rejected rather than coerced to `0`.

### 6. CSV formula injection & Excel mangling of international phones
- **Location**: `src/app/[lang]/(app)/admin/admin-client.tsx:372-375,530-559`
- **Root cause**: `toCsv()` writes a UTF-8 BOM for Excel without neutralizing leading `=`, `+`, `-`, `@`, `\t`, or `\r`. User-editable `displayName` / `displayNameHe` starting with `=` or `+` execute as formulas in Excel/Sheets, and `+`-prefixed international phones (e.g., `+14155552671`) get mangled into formulas or scientific notation.
- **Fix**: Prefix any cell whose string value matches `/^[=+\-@\t\r]/` with a leading single quote (`'`) before applying RFC 4180 quoting.
- **Tests**: Extract or test the CSV cell escaping helper against `=1+1`, `+14155552671`, `-foo`, `@bar`, `\tcmd`, `\rcmd`, and strings containing quotes/commas/newlines.

---

## P1 — Medium Severity (User-Facing UX & Validation)

### 7. Phone input wipes `059-725XXXX`, corrupts `050-5XXXXXX`, blocks foreign/landline entry, and misaligns on desktop
- **Location**: `src/lib/contact.ts:81-106`, `src/components/contact-inputs.tsx:40-85`, `src/app/[lang]/(app)/welcome/welcome-form.tsx:66`
- **Root cause**:
  1. `fromMobileRest` (`src/lib/contact.ts:101`): `if (d.startsWith("9725")) d = d.slice(4)` has no length check (`d.length > REST_DIGITS`), so typing `059-725...` wipes the field on the 4th digit (`"9-725"` → `""`).
  2. `fromMobileRest` (`src/lib/contact.ts:102`): `else if (d.startsWith("05") && d.length > REST_DIGITS) d = d.slice(2)` misfires on valid `050-5XXXXXX` numbers when inserting a digit before deleting (`050-5123456` → `051-23456X`).
  3. Empty `PhoneInput` locks into `"05"` mode (`isMobileOrEmpty("") === true`), so typing/pasting `+14155551234` or `03-1234567` silently fabricates a bogus Israeli mobile (`051-4155551`).
  4. Desktop alignment bug (`contact-inputs.tsx:43,49,61`, triggered by `welcome-form.tsx:66` passing `className="h-12 text-base"`): `textSize` removes `md:text-sm` from the `"05"` `<span>` (`16px`), while `cn("... text-base md:text-sm", "... text-base")` leaves `md:text-sm` (`14px`) on `<Input>`, causing `"05"` to crowd/overlap the first digit at `>=768px`.
- **Fix**:
  1. Guard the `9725` strip with `d.length > REST_DIGITS` (or move prefix stripping strictly to `onPaste` instead of guessing inside `onChange`, e.g., only strip `05` on paste when `d.length >= 10`).
  2. Add a small `"Other number"` toggle (and/or auto-switch out of `"05"` mode on `+` or non-`05` paste) so international and landline numbers can be entered cleanly.
  3. Pass `md:text-base` whenever overriding `text-base` (or make `textSize` consistent across both the `"05"` prefix `<span>` and `<Input>`).
- **Tests**: Add cases in `tests/contact.test.ts` for typing `059-725XXXX` digit-by-digit, editing `050-5XXXXXX` mid-string, pasting `+9725...` / `05...`, and entering `+14155551234` / `03-1234567`.

### 8. Welcome signup form wipes entered names on validation error
- **Location**: `src/app/[lang]/(app)/welcome/welcome-form.tsx:15-56`
- **Root cause**: `name_en` and `name_he` are uncontrolled `<Input>`s inside a React 19 `<form action={action}>` (`useActionState`), while `phone` is controlled via `useState`. Submitting with an invalid phone causes React 19 to call `form.reset()`, clearing both name inputs while keeping `phone`; fixing the phone and resubmitting then fails with `name_required`.
- **Fix**: Make `nameEn` and `nameHe` controlled via `useState("")` (matching `phone` and `SettingsSheet`). Also replace in-place `nameFields.reverse()` with `[...nameFields].reverse()`.
- **Tests**: Manual check on `/welcome`: enter names + invalid phone → submit → verify both names remain populated.

### 9. Deactivated signed-in users bounce off `/login` and still receive web push
- **Location**: `src/app/[lang]/(app)/login/page.tsx:30-33`, `src/server/push.ts:46-54`
- **Root cause**:
  - `login/page.tsx:30-32` redirects whenever `me` is truthy without checking `me.status === "deactivated"`, bouncing deactivated users away from `/login` back to `/` (where `SiteHeader` also hides Login).
  - `pushTo()` (`src/server/push.ts:46-54`) queries `players` without filtering `status = 'active'` (unlike `email.ts:122`), so deactivated players still receive web push notifications.
- **Fix**:
  1. In `login/page.tsx`, if `me?.status === "deactivated"`, render `<LoginForm next={next} initialError="deactivated" />` (and/or offer sign-out / account switching).
  2. In `pushTo()` (`src/server/push.ts`), filter to active players (`status = 'active'`) and skip push subscriptions belonging to inactive/deactivated players.
- **Tests**: Verify in `tests/notifications.test.ts` or `tests/db/server.test.ts` that deactivated players are excluded from push dispatch.

### 10. Hebrew-only profiles display their name twice
- **Location**: `src/app/[lang]/(app)/players/[id]/page.tsx:49`
- **Root cause**: Self-signup with only a Hebrew name sets `display_name = nameHe` and `display_name_he = nameHe` (`src/server/actions/auth.ts:97-98`). Line 49 computes `const otherName = locale === "he" ? (p.displayNameHe ? p.displayName : null) : p.displayNameHe` without checking `otherName !== name`, showing the same Hebrew name twice in the header.
- **Fix**:
  ```ts
  const rawOther = locale === "he" ? (p.displayNameHe ? p.displayName : null) : p.displayNameHe;
  const otherName = rawOther && rawOther !== name ? rawOther : null;
  ```
- **Tests**: Check a Hebrew-only player profile in both `/players/[id]` and `/en/players/[id]`.

### 11. `isIsoDate` accepts impossible calendar dates (`2026-02-31`, `2026-99-99`)
- **Location**: `src/lib/dates.ts:34`, `src/lib/log-draft.ts:42`, `src/app/[lang]/(app)/today/page.tsx:31`, `src/lib/i18n/index.ts:34-48`
- **Root cause**: `Date.UTC(2026, 1, 31)` silently rolls over to `2026-03-03` instead of returning `NaN`. Invalid dates pass `isIsoDate`, `validatePlayedOn`, `decodeDraft`, and `/today?d=2026-02-31`, causing Postgres `22008` `DATE` errors (`"unknown"` on match submit) and a silent empty pending list with rolled-over `"3 March"` header on `/today`. Additionally, `decodeDraft` does not clamp stale draft dates older than `MAX_BACKDATE_DAYS` (7 days).
- **Fix**:
  1. In `isIsoDate` (`src/lib/dates.ts`), verify UTC round-trip: `dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === day` (and bound `y`, e.g., `y >= 1970` or `>= 2000`).
  2. Use `isIsoDate` and enforce the 7-day backdate lower bound (`MAX_BACKDATE_DAYS`) in `decodeDraft` (`src/lib/log-draft.ts`).
- **Tests**: Add `tests/dates.test.ts` testing `"2026-02-31"`, `"2026-99-99"`, `"2024-02-29"` (valid leap day), `"2026-02-29"` (invalid), and non-ISO strings; extend `tests/log-draft.test.ts` for impossible dates and dates older than 7 days.

### 12. URL-synced filters/drafts go stale on same-route navigation without params
- **Location**: `src/lib/url-state.ts:24-35`
- **Root cause**: `useUrlString` reads `sp.get(key)` only once in `useState(() => sp.get(key) ?? "")` on mount. Clicking **Log** from `/log?opp=<id>`, **Players** from `/admin/players?act=active`, **Matches** from `/admin?ms=disputed`, or **Ladder** from `/?inactive=1` clears the URL query string while leaving the UI stuck on the stale filter, opponent, or open `<details>`.
- **Fix**: Sync local state when `sp.get(key)` changes (tracking whether the change came from our own `replaceState` call vs. an external `searchParams` navigation so typing does not lag or jump).
- **Tests**: Manual check across `/log?opp=<id>` → nav **Log**, `/admin/players?act=active` → **Players**, `/admin?ms=disputed` → **Matches**, and `/?inactive=1` → **Ladder**.

### 13. Login form UX friction
- **Location**: `src/app/[lang]/(app)/login/login-form.tsx:96-125,139-149`
- **Root cause**:
  1. `<InputOTP pattern={REGEXP_ONLY_DIGITS}>` has no `pasteTransformer`, silently dropping pasted codes containing whitespace or hyphens (`" 123456"`, `"123 456"`), even though `verifyCode` strips non-digits.
  2. Clicking `"No, send to what I typed"` (line 117) only sets `asTyped(email)` without calling `send()`, contradicting its label and forcing a second click.
  3. `onBlur={() => setChecked(true)}` (line 96) fires on `mousedown` of the Submit button, inserting the amber typo suggestion box above the button before `mouseup` and shifting the button out from under the pointer.
- **Fix**:
  1. Add `pasteTransformer={(pasted) => pasted.replace(/\D/g, "")}` to `<InputOTP>`.
  2. Change the `"No, send to what I typed"` handler to call `setAsTyped(email); send();` (making sure `send()` reads the chosen address or skips the typo guard when explicitly accepted).
  3. Remove the eager `onBlur` layout shift — line 77 already checks `if (fix && asTyped !== email) return setChecked(true)` on submit (or render the suggestion below the button).
- **Tests**: Manual check on `/login`: paste `"123 456"` into OTP, trigger typo banner and verify click hits Submit reliably and `"No, send to what I typed"` actually dispatches the email.

### 14. Admin Players chip counts show `0` on valid mutually exclusive chips
- **Location**: `src/app/[lang]/(app)/admin/admin-client.tsx:442-448,490-491`
- **Root cause**: `pick()` clears `prof="complete"` ↔ `missing`, whereas `countFor(g, v)` evaluates `{ ...sel, [g]: v }` without mirroring that clearing. As a result, every `"Missing …"` chip displays `0` when `"Complete"` is active, and `"Complete"` displays `0` when any `"Missing …"` chip is active.
- **Fix**: Extract a shared `nextFilters(sel, g, v)` helper and use it in both `pick()` and `countFor()`.
- **Tests**: Manual check on `/admin/players`: toggle `"Complete"` and each `"Missing …"` chip and confirm counts match the resulting filtered list.

---

## P2 — Low Severity & Edge Cases

### 15. Avatar crop dialog edge cases
- **Location**: `src/components/avatar-crop-dialog.tsx:71-102,137-155`
- **Issues**:
  - Pinch-to-zoom divides by `pinch.current.dist` without guarding `=== 0` (poisons `view` with `NaN`); releasing a 3rd finger causes a zoom jump; `pointers`/`pinch` refs are not cleared when `file` changes.
  - `0×0` SVGs produce `Infinity`/`NaN` (`VIEW / 0`); undecodable files (e.g., HEIC on desktop Chrome) have no `onError` on `<img>`, leaving the modal blank with Save disabled.
  - `onWheel` zooms out on `deltaY === 0` (horizontal trackpad swipe), reads stale `view.zoom` instead of using a functional state update, and scrolls the modal simultaneously.
- **Fix**: Guard `dist === 0` and natural dimensions `<= 0`; re-baseline or clear `pinch` on pointer count change and reset `pointers`/`pinch` refs on `file` change; add `onError` on `<img>` showing a localized error message (and closing/allowing re-pick); ignore `deltaY === 0`, use functional `setView`, and prevent wheel scroll propagation when zooming.

### 16. `/today` can award `"Upset of the day (+0)"`
- **Location**: `src/lib/rating/day.ts:63`, `src/components/day-board.tsx:43`
- **Root cause**: `gap > 0` matches fractional gaps like `0.4`, displaying `"beat X (+0)"`.
- **Fix**: Guard with `Math.round(gap) > 0` (matching `biggestGain`'s `Math.round(r.delta) > 0`), or require a meaningful minimum gap (e.g., `>= 10`–`25`).
- **Tests**: Add a test in `tests/day.test.ts` with a sub-`0.5` rating gap confirming no upset award is emitted.

### 17. Share button error handling
- **Location**: `src/components/share-button.tsx:17-27`
- **Root cause**: Catches every `navigator.share` error as user cancellation instead of only `AbortError` (skipping the clipboard fallback on desktop/WebView errors), and `navigator.clipboard.writeText` has no availability guard or `try/catch`.
- **Fix**: Only return silently when `err instanceof DOMException && err.name === "AbortError"`; otherwise fall through to clipboard. Guard `navigator.clipboard?.writeText` in a `try/catch` and surface a failure toast if copying fails.

### 18. Smaller auth, admin, query, email & resilience gaps
- **`safeNext` skips localized login paths** (`src/lib/next-param.ts:17`): blocks `/login` and `/login?...`, not `/en/login` or `/he/login`. Apply `stripLocale(s)` before the check. Add cases in `tests/next-param.test.ts`.
- **`welcome/page.tsx` mutates during GET without cache invalidation or email** (`src/app/[lang]/(app)/welcome/page.tsx:28-30`): calls `linkOrCreatePlayer` (DB `UPDATE`) during render without calling `updateTag("ratings")` or sending the `firstLogin` admin email (unlike `verifyCode`). Move side effects to an appropriate path or trigger both on link/create (note: `updateTag` cannot run directly during render — check `node_modules/next/dist/docs/`).
- **Admin desktop matches table breaks Cmd/Ctrl+Click and text selection** (`src/app/[lang]/(app)/admin/admin-matches.tsx:182-190`): `<a onClick={e => e.preventDefault()}>` inside `<tr onClick={() => router.push(href)}>` prevents opening in a new tab and navigates away when dragging to select text. Let the `<a>` handle clicks natively and ignore `tr` clicks when text is selected (`window.getSelection()?.toString()`) or modifier keys are held.
- **Minor admin form bugs**:
  - `EnterMatch` (`src/app/[lang]/(app)/admin/admin-client.tsx:177-254`): keeps stale `error`/inputs across retries and dialog close/reopen — reset on close/success.
  - `PlayerForm` (`src/app/[lang]/(app)/admin/admin-client.tsx:282-287`): lacks `maxLength={60}` (returns misleading `"Enter your name"` on `> 60` chars).
  - `ClubSettingForm` (`src/app/[lang]/(app)/admin/settings/settings-form.tsx:25-55`): doesn't sync `n` when `value` updates and omits `noValidate`, so native HTML5 validation overrides the localized `invalidNumber` toast on Enter.
- **`getExternalResults(id)` missing UUID check** (`src/server/queries.ts:271`): lacks UUID regex validation before querying Postgres (unlike `getMatch`). Return `[]` (or `null`) on invalid UUID.
- **`renderEmail` `siteUrl` interpolation** (`src/lib/email-template.ts:36`): interpolates `c.siteUrl` unescaped and without stripping a trailing slash. Strip trailing `/` and escape HTML attribute value.
- **Missing error boundaries**: no `error.tsx` or `global-error.tsx` exist in `src/app/`. Add localized boundaries per Next.js `16.5` docs in `node_modules/next/dist/docs/`.

---

## Verification Checklist

### Automated
- [ ] `npm test` passes (including new tests for `dates`, `log-draft`, `contact`, `match-validation`, `day`, `next-param`, CSV escaping, and DB tests for pagination / overdue `updatePending` / merged `unvoid` / cancelled `adminEditMatch`).
- [ ] `npm run typecheck` passes.
- [ ] `npm run lint` passes with 0 errors and 0 warnings.
- [ ] `npm run build` succeeds.

### Targeted Manual QA
- [ ] Dispute a match → admin push/email link opens `/admin` (not 404).
- [ ] Open an overdue (`auto_confirm_at <= now()`) pending match → no player Confirm/Dispute/Edit/Cancel actions or reminder countdown shown.
- [ ] Try saving a match with half-filled game row (`11` vs blank) → rejected instead of saving `11-0`.
- [ ] Export Players CSV with `=cmd` name and `+14155552671` phone → both are prefixed with `'` and safe in Sheets/Excel.
- [ ] Type `059-7251234`, edit `050-5123456`, paste `+14155551234`, and inspect `/welcome` phone prefix alignment at desktop width (`>=768px`).
- [ ] Submit `/welcome` with valid names + invalid phone → names stay populated.
- [ ] Visit `/login` while signed in as a deactivated user → shows deactivated message instead of bouncing to `/`.
- [ ] Open a Hebrew-only profile in both Hebrew and English → name appears once.
- [ ] Visit `/today?d=2026-02-31` → rejected / normalized cleanly, no `"3 March"` rollover.
- [ ] Click nav link from `/log?opp=<id>`, `/admin/players?act=active`, `/admin?ms=disputed`, and `/?inactive=1` → filter/draft resets.
- [ ] Paste `"123 456"` into `/login` OTP input → digits populate cleanly; typo button sends on one click without shifting Submit.
