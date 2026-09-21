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

## TD-004 — `user_timezone` is not validated as an IANA zone on the way in

**Area:** Date handling / first-run setup
**Added:** 2026-09-21
**Current version:** 0.33.0+

### The problem

`completeSetup`'s Zod schema in `lib/actions/setup.ts` validates the timezone as
`z.string().trim().min(1, "Elegí una zona horaria").max(64)`. Any non-empty string of 64
characters or fewer is stored, including `"hello world"`.

`Intl.DateTimeFormat` throws `RangeError: Invalid time zone specified` on a bad zone — verified
for `"Not/AZone"`, `"hello world"` and `""`. Since TD-002 and TD-003, essentially every
date-only value in the application resolves through the stored setting, so one bad value would
throw across the whole app rather than in one place.

### What is already mitigated

`getHouseholdTimezone()` probes the stored value with `Intl.DateTimeFormat` and falls back to
`DEFAULT_TIMEZONE` with a logged error if it is unusable. A household therefore sees Buenos
Aires dates rather than an error page. That is a guard at the **read** boundary, deliberately
added because that function is now the funnel every date-only value passes through.

`lib/actions/setup.ts:132` still calls `getDateOnlyInTZ(new Date(), timezone)` with the
unvalidated value directly, before it is ever stored, so the first-run flow itself would throw
on a bad zone.

### Preferred approach

Validate in the schema, against `Intl.supportedValuesOf("timeZone")` or a `try`/`catch` probe
in a Zod `refine`, so a bad zone is rejected with a message at the point of entry instead of
being absorbed at every read. The read-side guard stays regardless — values already stored, and
values written by any future path, are not covered by an input-side check.

### Why it is deferred

It is an input-validation change in the first-run flow, reachable only once per household and
only by an admin typing a zone by hand, and the read-side guard already prevents the
application-wide failure. It wants to be done alongside whatever UI change offers a proper zone
picker rather than a free-text field.

### Triggers for doing it

Any of: the first-run flow gains a timezone picker; a household reports dates in the wrong zone
with `[settings] user_timezone is not a valid IANA zone` in the logs; or setup starts throwing
on the timezone step.
