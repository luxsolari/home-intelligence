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

## Timezone Architecture

- `settings.user_timezone`: IANA timezone string (e.g. `"America/Argentina/Buenos_Aires"`). Set via Configuración → General.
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

Run `pnpm lint:dates` to catch risky patterns (`new Date(...)` and `differenceInDays(new Date(...))`) on known date-only fields.

## Migration Note

Migration `022_split_transaction_date_and_occurrence_timestamp.sql` restores `transactions.transaction_date` to SQL `DATE` and preserves legacy timestamp data in `transaction_occurred_at`.

Migration `023_enable_datetime_precision_for_subscriptions_assets.sql` adds precise datetime columns for subscriptions and upgrades asset `last_updated` to TIMESTAMPTZ.

Script `025_seed_user_timezone.sql` seeds the `user_timezone` settings key with `"America/Argentina/Buenos_Aires"`.
