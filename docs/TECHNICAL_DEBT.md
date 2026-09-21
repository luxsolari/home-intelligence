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

## TD-002 — `toLocalDateString()` reads the server's timezone, not the household's

**Area:** Date handling / price and rate ingestion
**Added:** 2026-09-21
**Current version:** 0.33.0

### The problem

`toLocalDateString()` in `lib/utils.ts` builds a `YYYY-MM-DD` string from `getFullYear()`,
`getMonth()` and `getDate()`:

```ts
export function toLocalDateString(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}
```

Those getters read the **runtime's** timezone, not the configured `user_timezone`. On a
developer's machine in Argentina that is `America/Argentina/Buenos_Aires` and the result is
correct. On Vercel, Node runs in UTC — there is no `vercel.json` and no `TZ` variable anywhere
in the repository — so between 21:00 and midnight Argentine time the helper returns **tomorrow's
date**.

Demonstrated with one instant, `2026-09-22T01:30:00Z`, which is 22:30 on 2026-09-21 in Buenos Aires:

| Runtime | `toLocalDateString()` returns |
|---|---|
| `TZ=America/Argentina/Buenos_Aires` (a dev laptop) | `2026-09-21` — correct |
| `TZ=UTC` (a Vercel server) | `2026-09-22` — tomorrow |

This is the same off-by-one the helper was written to fix. The fix worked where it was tested
and not where it runs.

### Why it matters

Every affected column is `DATE NOT NULL` — date-only, so there is no timezone to recover the
truth from afterwards. 8 call sites across 5 modules:

- `lib/actions/exchange-rates.ts` (2) — `exchange_rates.recorded_at`
- `lib/actions/crypto-prices.ts` (1) — `crypto_prices.recorded_at`
- `lib/actions/market-prices.ts` (2) — `market_prices.recorded_at`
- `lib/actions/investments.ts` (3) — a snapshot `recorded_at` plus two `.gte("recorded_at", …)`
  window boundaries, so reads shift as well as writes
- `app/api/export/route.ts` (1) — export filename only, cosmetic

`supabase/migrations/20230101000018_cleanup_future_dated_rates.sql` already deletes rows
`WHERE recorded_at > CURRENT_DATE`, described in its own comment as "timezone bug cleanup".
A migration exists to clean up the rows this helper produces, which is the strongest available
evidence that it produces them in this deployment.

Neither `pnpm lint:dates` nor `docs/14-date-handling-contract.md` covers the pattern: the linter
looks for bare `new Date()` on date-only fields and does not inspect `getFullYear()`/`getMonth()`/
`getDate()` composition, and the contract does not mention this helper at all.

### Preferred approach

Resolve the date in the household's configured timezone rather than the runtime's, via
`lib/date-utils.ts` and the `user_timezone` setting, the way the rest of the codebase already
does. The date contract should then name the `getFullYear()`/`getMonth()`/`getDate()` composition
as a violation, and `scripts/validate-date-contract.mjs` should fail on it so it cannot come back.

### Why it is deferred

It changes what gets written to four financial tables and shifts two read windows, which is more
than a drive-by. It wants its own change with focused regression tests around the 21:00–midnight
boundary and DST, plus a decision on whether existing future-dated rows are corrected or left.

### Triggers for doing it

Any of: a household member reports a rate or price dated tomorrow; work touches the sync actions
for another reason; or the date contract gets a review pass.
