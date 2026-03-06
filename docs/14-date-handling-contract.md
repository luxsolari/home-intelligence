# Date Handling Contract

This document defines the project-wide contract for date values to prevent timezone-induced off-by-one errors.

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

## Utilities

Use `lib/date-utils.ts` for date handling:

- `normalizeDateOnly(value)`
- `normalizeTimeHHmm(value)`
- `combineDateOnlyAndTimeToISOString(date, time)`
- `parseFlexibleDateTime(value)`
- `daysUntilDateTime(value, now?)`
- `parseDateOnly(value)`
- `parseDateOnlyToLocalDate(value)`
- `formatDateOnlyCompactAR(value)`
- `daysUntilDateOnly(value, now?)`
- `addDaysToDateOnly(value, days)`

## Guardrail

Run `pnpm lint:dates` to catch risky patterns (`new Date(...)` and `differenceInDays(new Date(...))`) on known date-only fields.

## Migration Note

Migration `022_split_transaction_date_and_occurrence_timestamp.sql` restores `transactions.transaction_date` to SQL `DATE` and preserves legacy timestamp data in `transaction_occurred_at`.

Migration `023_enable_datetime_precision_for_subscriptions_assets.sql` adds precise datetime columns for subscriptions and upgrades asset `last_updated` to TIMESTAMPTZ.
