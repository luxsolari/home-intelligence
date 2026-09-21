# Date Handling Contract

This document defines the project-wide contract for date values to prevent timezone-induced off-by-one errors and incorrect timestamp storage.

## Field Types

Use one of these two categories for every date field:

1. `DateOnly` (calendar date, no time):

- `transactions.transaction_date`
- legacy compatibility fields only (paired with DateTime fields where available)

1. `DateTime` (timestamp with time):

- `transactions.transaction_occurred_at`
- `subscriptions.renewal_at`, `subscriptions.trial_end_at`
- `assets.last_updated`
- `settings.ultimo_veraz` (ISO datetime)
- `created_at`, `updated_at`
- sync timestamps and job run metadata
- audit/telemetry timestamps

## Rules

1. User-entered event datetimes must be captured and displayed with hour/minute precision.
2. Persist event time in explicit DateTime fields (`*_at` or equivalent), not in date-only columns.
3. Keep date-only compatibility columns canonical (`YYYY-MM-DD`) when they still exist.
4. Do not parse date-only strings with `new Date("YYYY-MM-DD")`.
5. Use local date+time composition helpers when converting form inputs to ISO.
6. **Never store a naive local time as UTC directly.** Always use `combineDateOnlyAndTimeToISOString(date, time, ianaTimezone)` with the user's IANA timezone from `settings.user_timezone`. Default: `"America/Argentina/Buenos_Aires"`.
7. **Never display timestamps using `date.getHours()` or other runtime-local methods** in components that can run server-side. Always use `formatDateTimeInTZ(input, ianaTimezone)` with the timezone from `useTimezone()` (client components) or from settings (server components).
8. **Never derive a date-only value from the runtime's timezone.** Composing `YYYY-MM-DD` out of `getFullYear()`/`getMonth()`/`getDate()` — or calling `toDateOnlyStringFromDate()` on `new Date()` — reads whatever zone the process happens to run in. On Vercel that is UTC, so between 21:00 and midnight Argentine time it yields tomorrow's date. Use `getDateOnlyInTZ(date, ianaTimezone)` with `getHouseholdTimezone()` from `lib/actions/settings.ts`.

   This is exempt in **client components only**, where the browser's zone is the viewer's own. Server actions, route handlers and server components are not exempt. The one reviewed exception in `lib/date-utils.ts` carries a `date-contract-allow:` marker naming its reason: it is the inverse of `parseDateOnlyToLocalDate`, a local round trip that never crosses a zone.

   Household-global rows (`exchange_rates`, `crypto_prices`, `market_prices`, `investment_valuation_snapshots`) resolve against the **global** setting, not a per-user override — two members in different timezones must not stamp the same price with two different dates. `getHouseholdTimezone()` does this.

   Cost of getting it wrong: every one of those columns is `DATE NOT NULL`, so there is no timezone left in the stored value to recover the truth from. See `docs/TECHNICAL_DEBT.md` TD-002.

9. **Never read "the current year" or "the current month" off a bare `Date` server-side.** Same cause as rule 8 at coarser granularity: `new Date().getFullYear()` and `.getMonth()` read the runtime's zone, so in UTC the last three hours of every month already belong to the next one, and the last three hours of 31 December to the next year. Use `getDatePartsInTZ(date, ianaTimezone)`, whose `month` is **1-indexed** unlike `Date#getMonth()`.

   `daysUntilDateOnly(target, now, ianaTimezone?)` takes the zone as an optional third argument. Server callers must pass it; client callers should omit it, since there the browser's zone is the viewer's own. Its day difference is taken between two UTC midnights, so it is exact — subtracting two *local* midnights is 23 or 25 hours across a DST transition, which made `daysUntilDateOnly` report 3 instead of 2 for 31 Oct → 2 Nov in New York.

   `pnpm lint:dates` does **not** catch this pattern. A bare `.getFullYear()` for a year number is legitimate in about twenty places, so flagging it safely is not possible; rule 9 is a review rule, not a mechanical one. See `docs/TECHNICAL_DEBT.md` TD-003.

## Timezone Architecture

- `settings.user_timezone`: IANA timezone string (e.g. `"America/Argentina/Buenos_Aires"`). Chosen at first run in `components/setup/setup-wizard.tsx` and changeable afterwards by an admin in **Admin → Sistema → General** (`components/admin/settings-sistema.tsx`), both from the `COMMON_TIMEZONES` list. Changing it does not re-date existing rows; history stays as it was recorded.
- **Display and recording read it differently, on purpose.** `app/(dashboard)/layout.tsx` feeds `TimezoneProvider` from `getSetting("user_timezone")`, which layers a per-user override over the global, so each member sees timestamps in their own zone. Date-only *writes* use `getHouseholdTimezone()`, which reads the **global** value only, so one household-global price cannot be stamped with two different dates.
- Validated by `isValidTimeZone()` at three boundaries: the first-run schema, the four generic `upsert*` settings actions, and `getHouseholdTimezone()`'s read. `Intl` throws `RangeError` on an unknown zone rather than returning a flag, so probing is the only check available.
- `TimezoneProvider` (`components/providers/timezone-context.tsx`): React context loaded once in `app/(dashboard)/layout.tsx`. Client components consume it via `useTimezone()`.
- Server components (e.g. `app/(dashboard)/page.tsx`) read `user_timezone` from settings and call `formatDateTimeInTZ` directly.

### Storage fix (server actions)

```ts
// lib/actions/transactions.ts — createTransaction / updateTransaction
const { data: tzData } = await supabase.from("settings").select("value").eq("key", "user_timezone").maybeSingle()
const userTimezone = tzData?.value || DEFAULT_TIMEZONE
const transactionOccurredAt = combineDateOnlyAndTimeToISOString(dateStr, timeStr, userTimezone)
```

### Display fix (client components)

```tsx
import { useTimezone } from "@/components/providers/timezone-context"
import { formatDateTimeInTZ } from "@/lib/date-utils"

const timezone = useTimezone()
// ...
<span>{formatDateTimeInTZ(transaction.transaction_occurred_at, timezone)}</span>
```

## Utilities

Use `lib/date-utils.ts` for date handling:

- `normalizeDateOnly(value)`
- `normalizeTimeHHmm(value)`
- `naiveLocalTimeToUTCISO(dateOnly, timeHHmm, ianaTimezone)` — converts naive local time to correct UTC ISO string
- `combineDateOnlyAndTimeToISOString(date, time, ianaTimezone?)` — uses TZ-aware conversion when timezone provided
- `formatDateTimeInTZ(input, ianaTimezone, options?)` — TZ-deterministic display formatter. Given a `YYYY-MM-DD` string it returns the date alone: a date-only value denotes no instant, so it has no hour to show in any zone, and reading it as UTC midnight would move it to the previous day in Buenos Aires. Prefer passing the DateTime field and letting the DateOnly be the fallback, as the transaction list does.
- `parseFlexibleDateTime(value)`
- `daysUntilDateTime(value, now?)`
- `parseDateOnly(value)`
- `parseDateOnlyToLocalDate(value)`
- `formatDateOnlyCompactAR(value)` — **date-only**, no TZ needed
- `daysUntilDateOnly(value, now?)`
- `addDaysToDateOnly(value, days)`

## Guardrail

Run `pnpm lint:dates` (`scripts/validate-date-contract.mjs`) over `app/`, `components/` and `lib/`. It flags:

- `new Date(...)` and `differenceInDays(new Date(...))` on known date-only fields;
- `YYYY-MM-DD` composed from `getFullYear()`/`getMonth()`/`getDate()`, anchored on the `` getFullYear()}-${ `` shape so it matches date-string composition and not legitimate uses such as `Date.UTC(d.getFullYear(), d.getMonth(), d.getDate())`;
- `toDateOnlyStringFromDate(new Date(...))`, the same helper applied to "now".

The last two skip files with a `"use client"` directive, per rule 8, and honour a `date-contract-allow: <reason>` comment on the flagged line or the line directly above it. The marker must be adjacent — the check does not scan a whole comment block.

## Migration Note

Migration `022_split_transaction_date_and_occurrence_timestamp.sql` restores `transactions.transaction_date` to SQL `DATE` and preserves legacy timestamp data in `transaction_occurred_at`.

Migration `023_enable_datetime_precision_for_subscriptions_assets.sql` adds precise datetime columns for subscriptions and upgrades asset `last_updated` to TIMESTAMPTZ.

Script `025_seed_user_timezone.sql` seeds the `user_timezone` settings key with `"America/Argentina/Buenos_Aires"`.
