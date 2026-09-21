# Technical Debt

Tracked architectural decisions that were deferred in favor of a simpler short-term solution. Each entry includes the current approach, the preferred long-term approach, and the conditions under which upgrading makes sense.

---

## TD-001 — Deleted-User Records: Placeholder vs. Soft-Delete

**Area:** User management / data integrity
**Added:** 2026-03-12
**Current version:** 0.5.5+

### Current approach (implemented)

When a user is deleted, their records (`transactions`, `subscriptions`, `assets`) are reassigned to a system placeholder profile called **"Usuario Eliminado"** (`id = 00000000-0000-0000-0000-000000000001`, `is_system = true`).

- Budget totals remain accurate in "all" scope — orphaned records are attributed to the placeholder and are always included.
- Admins see these records in both "all" and "mine" scopes; the creator badge displays "Usuario Eliminado" as a visual indicator.
- Non-admin members only see orphaned records in "all" scope (not in "mine").
- The placeholder is protected from accidental deletion via an RLS policy that blocks deleting rows where `is_system = true`.

### Preferred long-term approach (Option C)

**Soft-delete profiles.** Instead of hard-deleting from `auth.users`, revoke the user's session and mark their profile row as `deleted_at = now()`. The profile row remains as a valid FK target, so all `created_by`/`updated_by` references stay intact forever.

```sql
ALTER TABLE public.profiles ADD COLUMN deleted_at TIMESTAMPTZ;
-- Remove the CASCADE FK so deleting from auth.users doesn't wipe the profile
ALTER TABLE public.profiles DROP CONSTRAINT profiles_id_fkey;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_auth_user_id_fkey
  FOREIGN KEY (id) REFERENCES auth.users(id) ON DELETE SET NULL DEFERRABLE;
```

Additional changes required:
- Every query that reads `profiles` must add `WHERE deleted_at IS NULL` to exclude soft-deleted users from lists, pickers, and permission checks.
- Auth revocation: call `supabase.auth.admin.deleteUser()` (removes login access) but keep the profile row by ensuring the FK no longer cascades.
- The `handle_new_user` trigger must exclude soft-deleted profiles from the first-user admin promotion check.
- User management UI must filter `deleted_at IS NULL` everywhere profiles are listed.
- The `is_system` column and placeholder profile become unnecessary once soft-delete is in place.

### When to upgrade

Upgrade when any of these become true:
- Audit requirements demand a full attribution trail (who created/edited each record, always).
- The household grows large enough that placeholder-attributed records become hard to manage.
- A compliance or legal reason requires knowing the original author of a record even after they leave.

### Migration path

1. Add `deleted_at` column to `profiles`.
2. Change the FK constraint from CASCADE to SET NULL (deferrable).
3. Migrate existing placeholder-owned records back to the original user if any audit log is available; otherwise leave them under the placeholder or reassign to admin.
4. Update all `getAllProfiles()` calls, permission checks, and UI components to filter `deleted_at IS NULL`.
5. Remove the `is_system` placeholder infrastructure (migration + constant + filter logic) once Step 4 is fully in place.

---

## TD-002 — `toLocalDateString()` read the server's timezone, not the household's — **RESOLVED**

**Area:** Date handling / price and rate ingestion
**Added:** 2026-09-21
**Resolved:** 2026-09-21
**Current version:** 0.33.0+

### What it was

`toLocalDateString()` in `lib/utils.ts` composed `YYYY-MM-DD` from `getFullYear()`,
`getMonth()` and `getDate()`. Those getters read the **runtime's** timezone, not the
configured `user_timezone`. On a developer's machine in Argentina the result was correct;
on Vercel, where Node runs in UTC — no `vercel.json`, no `TZ` anywhere in the repository —
it returned tomorrow's date between 21:00 and midnight Argentine time.

Demonstrated with one instant, `2026-09-22T01:30:00Z`, which is 22:30 on 2026-09-21 in
Buenos Aires:

| Runtime | Returned |
|---|---|
| `TZ=America/Argentina/Buenos_Aires` (a dev laptop) | `2026-09-21` — correct |
| `TZ=UTC` (a Vercel server) | `2026-09-22` — tomorrow |

Every affected column is `DATE NOT NULL`, so nothing in the stored value could recover the
truth afterwards. `supabase/migrations/20230101000018_cleanup_future_dated_rates.sql` already
deleted rows `WHERE recorded_at > CURRENT_DATE`, describing itself as "timezone bug cleanup" —
a cleanup existed for the rows this helper produced.

### What was done

- `toLocalDateString()` deleted. All 8 call sites now use `getDateOnlyInTZ(date, timezone)`
  from `lib/date-utils.ts`, which resolves through `Intl.DateTimeFormat.formatToParts` and
  takes the zone as an argument rather than reading ambient state.
- `getHouseholdTimezone()` added to `lib/actions/settings.ts`, replacing what would have been
  a fifth ad-hoc way of reading the setting. It reads the **global** value deliberately: rates,
  crypto and market prices are household-global rows, so two members in different timezones
  must not stamp the same price with two different dates. Falls back to `DEFAULT_TIMEZONE`
  when the setting is absent or unreadable, which covers the unauthenticated sync path.
- The two `investment_valuation_snapshots` read windows in `lib/actions/investments.ts` were
  rebuilt in date-only space — `addDaysToDateOnly(getDateOnlyInTZ(now, tz), -days)` — instead
  of `new Date()` plus `setDate()`. Formatting the boundary correctly while still computing it
  from runtime-local arithmetic would have been half a fix.
- `lib/date-utils.ts` carried a byte-identical duplicate, `toDateOnlyStringFromDate()`. It is
  kept, because it has one legitimate caller: it is the inverse of `parseDateOnlyToLocalDate`
  inside `addDaysToDateOnly`, a local round trip that never crosses a zone — verified correct
  across UTC, Buenos Aires, New York, Lord Howe and Chatham, including DST-transition dates.
  It now carries a warning and a `date-contract-allow:` marker.
- Rule 8 added to `docs/14-date-handling-contract.md`; `pnpm lint:dates` now fails on the
  pattern, exempting `"use client"` files. Verified by reintroducing both shapes of the bug
  and watching the linter reject each.
- Four regression tests in `lib/date-utils.test.ts` pin the 21:00–midnight rollover, runtime
  independence, a DST-observing zone across a transition where the zone's midnight moves from
  05:00Z to 04:00Z, and the window-boundary arithmetic.

### Corrections to the original entry

- **DST was overstated.** Buenos Aires has had no DST since 2009 — verified against Node's
  tzdata as a fixed UTC−03:00 in both January and July. DST matters here only because
  `user_timezone` is configurable, which is why the regression test uses New York.
- **The scope was understated.** The original entry missed the duplicate helper in
  `date-utils.ts`, and missed that `since` was computed with runtime-local `setDate()` before
  it ever reached the formatter.
- **Exposure was narrower than implied.** There is no cron. Sync fires only from
  `components/sync/auto-sync-on-load.tsx` on dashboard mount, so producing a bad row required
  someone opening the dashboard between 21:00 and midnight — which is, unhelpfully, exactly
  when a household checks its finances.

### Left undone, deliberately

Existing future-dated rows are **not** corrected. Migration 018 blind-`DELETE`d them and that
destroyed real rate data; shifting a date that cannot be verified against its source is
guessing. New rows are correct from here; the old ones stand as known-noisy history.

---

## TD-003 — Year- and month-granularity server reads used the runtime timezone — **RESOLVED**

**Area:** Date handling / dashboard and notification windows
**Added:** 2026-09-21
**Resolved:** 2026-09-21
**Current version:** 0.33.0+

### What it was

TD-002 fixed the date-only *writes*. The same root cause survived at coarser granularity in
server-side code, where `new Date().getFullYear()` / `.getMonth()` read the runtime's zone:

| Location | Granularity | Was wrong for |
|---|---|---|
| `app/(dashboard)/proyecciones/page.tsx` | month | last 3 hours of any month |
| `app/(dashboard)/suscripciones/page.tsx` | year + month | month and year boundaries |
| `app/(dashboard)/balances/page.tsx` | year | last 3 hours of 31 Dec |
| `app/api/dashboard/top-transactions/route.ts` | year + month | month and year boundaries |
| `lib/actions/notifications.ts` | year + month, and "today" | boundaries, and 3h daily |
| `lib/subscription-utils.ts` | year + month | month and year boundaries |

Verified: at `2026-10-01T01:30:00Z` the household date is 30 September and UTC's is 1 October;
at `2027-01-01T01:30:00Z` the household is still in 2026 and UTC is in 2027.

### What was done

- `getDatePartsInTZ(date, ianaTimezone)` added to `lib/date-utils.ts`, returning
  `{ year, month, day }` with **`month` 1-indexed** — matching `parseDateOnly` and SQL rather
  than `Date#getMonth()`. It returns non-nullable and throws on the unreachable parse failure:
  a silent fallback to a wrong date is the bug class this helper exists to prevent.
- All six locations resolve year, month and "today" through it with `getHouseholdTimezone()`.
- `daysUntilDateOnly()` takes an optional third `ianaTimezone`. Optional is correct here, unlike
  in `buildSubscriptionProjection`: its callers are dominated by client components, where the
  browser's zone *is* the viewer's own. The three server-side callers in `notifications.ts` now
  pass the household zone.
- `buildSubscriptionProjection()` takes `ianaTimezone` as a **required** fourth argument. It has
  exactly one production caller, so making every caller say which zone it means costs nothing —
  and an optional zone that silently moves which month a projection starts in is the same
  footgun as the original bug.
- `startOfTodayLocal()` deleted; it existed only to serve the old `daysUntilDateOnly`.
- Rule 9 in `docs/14-date-handling-contract.md`. Unlike rule 8 this is a **review rule, not a
  lint rule**: a bare `.getFullYear()` for a year number is legitimate in about twenty places,
  so no pattern flags it without drowning `pnpm lint:dates` in false positives.
- Six regression tests pinning the month boundary, the year boundary, the 1-indexing, the
  zone-aware day count, and the DST case below.

### A latent bug found and fixed on the way

`daysUntilDateOnly` subtracted two **local** midnights and took the ceiling. Local midnight to
local midnight is 23 or 25 hours across a DST transition, so the quotient was not a whole
number. Measured under `TZ=America/New_York` with "today" as 31 October 2026, the day US DST
ends:

| Target | Old (ceil of local midnights) | New (UTC anchors) |
|---|---|---|
| `2026-11-01` | 1 | 1 |
| `2026-11-02` | **3** | 2 |

The difference is now taken between two `Date.UTC` midnights, which is always an exact multiple
of a day. Buenos Aires never hit this — it has no DST — but the function runs in client
components, so any viewer in a DST-observing zone would have seen it.

### Left undone

Nothing from the original entry.

---

## TD-004 — `user_timezone` was not validated as an IANA zone on the way in — **RESOLVED**

**Area:** Date handling / settings writes
**Added:** 2026-09-21
**Resolved:** 2026-09-21
**Current version:** 0.33.0+

### What it was

`completeSetup`'s Zod schema validated the timezone as `z.string().trim().min(1).max(64)`, so any
non-empty string of 64 characters or fewer was storable, including `"hello world"`.
`Intl.DateTimeFormat` throws `RangeError: Invalid time zone specified` on a bad zone — verified for
`"Not/AZone"`, `"hello world"` and `""`. Since TD-002 and TD-003, essentially every date-only value
in the application resolves through that setting.

### Correction to the original entry

The original entry said this "wants to be done alongside whatever UI change offers a proper zone
picker rather than a free-text field." **That premise was wrong: the picker already exists.**
`components/setup/setup-wizard.tsx` renders a `<Select>` over the 13 curated zones in
`lib/timezones.ts`. So the practical exposure was never an admin fat-fingering a zone name.

The real gap was elsewhere, and worse: the four generic `upsert*` actions in
`lib/actions/settings.ts` take an arbitrary `(key, value)`, and **Server Actions are
network-callable endpoints**. Validating only the first-run schema would have left
`upsertSetting("user_timezone", "hello world")` wide open.

### What was done

- `isValidTimeZone(value)` added to `lib/date-utils.ts` — a pure predicate, since `Intl` throws
  rather than returning a flag and three separate boundaries needed the same probe.
- Applied at all three: the first-run schema (as a Zod `refine`), all four generic `upsert*`
  actions (via an `invalidTimezoneError` guard keyed on `TIMEZONE_KEY`), and
  `getHouseholdTimezone()`'s read.
- The read guard is **kept** rather than replaced by the write validation. Rows stored before the
  validation existed are not covered by an input-side check, and that function is the funnel every
  date-only value passes through.
- Validated against `Intl` rather than against `COMMON_TIMEZONES`: the schema's job is "can the
  application use this zone", not "is it on the UI's shortlist". Otherwise widening the picker
  would need a schema change too.
- Four tests: the predicate's accept/reject cases, the write guard rejecting without touching the
  database, a valid zone still writing, and — closing the loop — that **every** value in
  `COMMON_TIMEZONES` is a zone the application can actually use, so a typo in the picker cannot
  offer a household something that throws.

The write guard was verified as a mechanism rather than observed green: removing it from
`upsertMultipleGlobalSettings` makes the new test fail, and restoring it makes all 247 pass.

---

## TD-005 — The household timezone could not be changed after first-run setup — **RESOLVED**

**Area:** Settings UI
**Added:** 2026-09-21
**Resolved:** 2026-09-21
**Current version:** 0.33.0+

### What it was

`components/setup/setup-wizard.tsx` was the only component in the codebase that touched
`user_timezone` — confirmed by grepping `components/` for `COMMON_TIMEZONES`, `TIMEZONE_KEY` and
`user_timezone`. The setting was written once, during first run, with no control anywhere to change
it afterwards. `docs/14-date-handling-contract.md` claimed it was "Set via Configuración → General",
which was not true and has been corrected.

After TD-002 and TD-003 that setting decides the date on every rate, price and valuation snapshot,
so picking wrong at first run mattered more than it used to.

### What was done

A timezone `<Select>` over `COMMON_TIMEZONES` in **Admin → Sistema → General**, beside the
household name, writing through `upsertGlobalSetting(TIMEZONE_KEY, …)` — which validates the value
as a real IANA zone as of TD-004, so a bad one returns an error rather than being stored. Admin-only
by virtue of living behind `app/(dashboard)/admin/layout.tsx`'s role check and
`upsertGlobalSetting`'s own admin guard.

Three details that were not obvious from the entry:

- **The page passes the GLOBAL value, not `settings.user_timezone`.** `getSettingsMap()` layers a
  per-user override on top, and this control edits the household setting that date-only values are
  recorded against. Showing the merged value would let an admin with an override edit a number they
  could not see. The page reads `getGlobalSetting(TIMEZONE_KEY)` explicitly, matching how
  `householdName` is already handled.
- **`router.refresh()` after a successful save.** `app/(dashboard)/layout.tsx` reads the timezone
  server-side and feeds `TimezoneProvider`, so without a refresh the UI would keep formatting in the
  old zone until the next navigation. Same reasoning as the household-name control's existing
  comment.
- **A valid zone outside the curated list renders honestly.** TD-004 validates against `Intl`, not
  against `COMMON_TIMEZONES`, so the API accepts any real zone. If the stored value is not on the
  list the control appends it as an explicit "configurada fuera de la lista" option rather than
  rendering blank, which would have left an admin unable to see what was actually set.

### Decided: existing rows are not re-dated

The entry flagged this as an open question. Changing the zone leaves every stored date-only value
as it was recorded, and the confirmation toast says so. Same reasoning as TD-002's decision not to
touch its future-dated rows: a date that cannot be verified against its source is not worth
rewriting, and the history is a record of what the application believed at the time.

### Not covered

Display still follows the per-user override while recording follows the global — see the date
contract's Timezone Architecture section. That asymmetry is deliberate and predates this work.
