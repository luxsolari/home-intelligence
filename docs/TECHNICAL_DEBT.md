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

## TD-003 — Year- and month-granularity server reads still use the runtime timezone

**Area:** Date handling / dashboard and notification windows
**Added:** 2026-09-21
**Current version:** 0.33.0+

### The problem

TD-002 fixed the date-only *writes*. The same root cause survives at coarser granularity in
server-side code, where `new Date().getFullYear()` / `.getMonth()` read the runtime's zone:

| Location | Granularity | Wrong for |
|---|---|---|
| `app/(dashboard)/proyecciones/page.tsx:22` | month (`now.getMonth() === 11`) | last 3 hours of any month |
| `app/(dashboard)/suscripciones/page.tsx` | year | last 3 hours of Dec 31 |
| `app/(dashboard)/balances/page.tsx` | year | last 3 hours of Dec 31 |
| `app/api/dashboard/top-transactions/route.ts` | year | last 3 hours of Dec 31 |
| `lib/actions/notifications.ts` | year | last 3 hours of Dec 31 |
| `lib/subscription-utils.ts` | year/month | month and year boundaries |

Separately, `daysUntilDateOnly()` calls `startOfTodayLocal()`, which is runtime-local. That is
correct in the client components that dominate its callers (`components/suscripciones/*`), but
`lib/actions/notifications.ts` calls it **server-side** at three sites, where "today" becomes
the UTC day for three hours each evening — shifting notification thresholds by one day.

The `pnpm lint:dates` pattern added for TD-002 does not catch these: it is anchored on the
`YYYY-MM-DD` composition shape, and a bare `.getFullYear()` for a year number is legitimate
in far too many places to flag safely.

### Why it is separate from TD-002

Different files, different blast radius. TD-002 changed what is written into four financial
tables; these shift a default year or a notification threshold for three hours a day, and at
year granularity only on December 31st. Bundling six more files plus a shared helper with
mixed client/server callers into the financial-write fix would have made the part that
actually matters harder to review.

### Preferred approach

Resolve "now" once per request against `getHouseholdTimezone()` and derive the year, month
and today-boundary from that, rather than from ambient runtime state. For
`daysUntilDateOnly()`, add an optional timezone parameter so server callers can pass the
household zone while client callers keep the browser default.

### Triggers for doing it

Any of: a projection or balance page defaults to the wrong year around New Year; a
notification fires a day early or late; or someone configures `user_timezone` to a zone far
from the server's.
