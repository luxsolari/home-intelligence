# Ahorro Estimado / Gasto Estimado Projection Rework

**Date:** 2026-08-07
**Status:** Approved

## Problem

The dashboard's Ahorro Estimado / Gasto Estimado KPI cards produce nonsensical
values (e.g. 45709.94%) and are not actually admin-controlled despite living
behind the admin-only `/admin/sistema` route. Root causes, all confirmed in
code:

- `projectedIncome` is computed once using only the savings card's model, then
  wrongly reused as the expense card's denominator too
  (`app/(dashboard)/page.tsx:465,489`). When both cards share a model/transfer
  setting, this forces `Gasto% = 100 − Ahorro%` always.
- Neither `calculateSavingsRate` nor `calculateExpenseRate`
  (`lib/projections.ts:13-21`) guards against a positive-but-tiny income
  denominator — only against `income <= 0`. Early in a month, before payday
  income posts, the ratio can explode into the thousands of percent.
- `settings-projections.tsx` writes projection settings to the per-user
  `user_settings` table via `upsertMultipleSettings`, even though the only UI
  for it lives behind an admin-only route — so an admin's changes only ever
  apply to their own session, never the household.
- `currentYear`/`currentMonth`/`elapsedDays` (`page.tsx:332-336, 435`) are
  derived from the raw server clock, not the household's `user_timezone` —
  and computed *before* `userTimezone` is even resolved, risking the wrong
  month being queried entirely near a Buenos Aires midnight boundary.
- The model ignores mechanisms the app already has, most notably Bola de
  Cristal scheduled transactions.

## Goals

- A single, correct, admin-controlled source of truth for projection
  behavior (model, sensitivity, transfer inclusion).
- Blend in known-future data (Bola de Cristal) wherever it can't introduce
  double-counting.
- Graceful degradation when a percentage would be meaningless.
- Timezone-correct date math, per the project's date-handling contract.

## Non-goals (explicitly deferred)

- **Subscriptions.** No schema link exists between `subscriptions` and
  `transactions` (`renewal_at` only advances via a manual "Renovar" click,
  with no FK either direction). Blending subscription cost into the
  projection risks double-counting a charge the user already logged
  manually. Deferred until there's a real link — either a schema change or a
  workflow change to how renewals are logged.
- **Internal investment activity.** Buys/sells/dividends/revaluation inside
  an investment account (`investment_movements` table) are invisible to the
  dashboard KPI code path today and would need new plumbing. Only
  cross-boundary transfers (deposits/withdrawals, already ordinary
  `transactions` rows) are considered — these mostly already work via the
  existing transfer-inclusion toggle.
- **Live FX re-conversion.** Historical transactions keep the exchange rate
  recorded at entry time; projections work in nominal "ARS as recorded"
  terms, same as today.

## Design

### 1. Unified global settings

Replace five per-user-scoped keys with four admin-only global keys, read and
written via the existing `getGlobalSetting`/`upsertGlobalSetting`
(`lib/actions/settings.ts:119-141`), which already enforce
`role === "admin"` server-side — no new permission plumbing needed.

| New global key | Type | Default | Replaces |
|---|---|---|---|
| `projection_model` | `"prorated_current" \| "actual_to_date" \| "last_month"` | `prorated_current` | `savings_projection_model`, `savings_projection_income_model` (legacy), `expense_projection_model` |
| `projection_sensitivity` | `"conservative" \| "normal" \| "aggressive"` | `normal` | `projection_sensitivity` (relocated only — was already a single shared key, not merged from two) |
| `projection_include_transfers` | `"true" \| "false"` | `true` | `savings_projection_include_transfers`, `expense_projection_include_transfers` |
| `projection_include_scheduled_expenses` | `"true" \| "false"` | `true` | *(new)* |

**Default model decision**: unify to `prorated_current` (today's effective
Ahorro-card default), not `actual_to_date` (today's effective Gasto-card
default) — makes "Gasto estimado" actually project forward by default
instead of just mirroring today's running total, consistent with its name.

**Migration** (new file, following the
`supabase/migrations/20260629000007_large_amount_global_setting.sql`
precedent — delete stale per-user rows, seed global defaults, no attempt to
carry forward prior per-user values):

```sql
DELETE FROM public.user_settings
WHERE key IN (
  'savings_projection_model',
  'savings_projection_income_model',
  'expense_projection_model',
  'expense_projection_include_transfers',
  'savings_projection_include_transfers',
  'projection_sensitivity'
);

INSERT INTO public.settings (key, value, updated_at) VALUES
  ('projection_model', 'prorated_current', now()),
  ('projection_sensitivity', 'normal', now()),
  ('projection_include_transfers', 'true', now()),
  ('projection_include_scheduled_expenses', 'true', now())
ON CONFLICT (key) DO NOTHING;
```

Any admin's previous per-session customization (e.g. Gasto card defaulting
to "Sin proyección") resets to the new shared default. This is an accepted,
intentional behavior change, not an oversight.

`components/configuracion/settings-projections.tsx` is rewritten: one model
selector, one sensitivity selector, one "incluir transferencias" toggle, one
"incluir gastos programados" toggle (shows "No aplica" when model = Sin
proyección — see §2, the floor never applies there regardless of this
toggle). `handleSave`/`handleResetDefaults` switch from
`upsertMultipleSettings` to `upsertGlobalSetting`. Copy updated to make
clear this configures the household, not a personal preference.

### 2. Projection formula

**Core fix**: compute `projectedIncome` and `projectedExpenses` exactly
**once each**, using the single unified model/sensitivity/transfers config,
and feed that same pair into both cards' math. Delete
`projectedExpensesForSavings`, `currentExpensesForSavingsProjection`, and
`lastExpensesForSavingsProjection` (`page.tsx:459-464, 481-488`) entirely —
do not leave them in place as coincidentally-identical parallel variables;
that would silently reintroduce the exact class of bug this rework fixes the
next time someone edits one call site and not the other.

```
statisticalIncome = resolveIncomeProjectedValue(model, currentIncome, lastIncome, elapsedDays, daysInMonth, sensitivity)
projectedIncome   = statisticalIncome   // never floored by scheduled data — see rationale below

statisticalExpenses = resolveExpenseProjectedValue(model, currentExpenses, lastExpenses, elapsedDays, daysInMonth, sensitivity)
knownExpenses       = currentExpenses + scheduledExpensesRemaining
projectedExpenses   = model === "actual_to_date"
  ? statisticalExpenses                                          // "Sin proyección" is exempt from the floor entirely
  : (includeScheduledExpenses ? Math.max(statisticalExpenses, knownExpenses) : statisticalExpenses)

savingsRateProjected = calculateSavingsRate(projectedIncome, projectedExpenses)
projectedExpenseRate = calculateExpenseRate(projectedIncome, projectedExpenses)
```

**Why income is never floored by scheduled data.** `knownExpenses` mixes a
certain figure (`currentExpenses`, real `is_projected=false` transactions
so far this month) with a speculative one (`scheduledExpensesRemaining`,
`is_projected=true` rows that never
auto-expire — `lib/actions/projected-transactions.ts` has no auto-expiry
logic, only manual confirm/delete). For expenses, trusting the speculative
figure as a floor is a safe-direction bias: worst case, the projection
overestimates spending. For income, the same trust is an unsafe-direction
bias — an unconfirmed scheduled income entry would inflate `projectedIncome`
and make the savings rate look better than reality based on money that
hasn't arrived, and it's directly gameable (schedule a hypothetical bonus,
watch the projected savings rate jump). So the floor applies to expenses
only. The Ahorro card still benefits, since its savings rate depends on the
now-more-accurate expense number.

**Why `actual_to_date` is fully exempt from the floor.** Under that model,
`resolveExpenseProjectedValue` already returns `currentExpenses` verbatim
(`lib/projections.ts:64`), so `statisticalExpenses === currentExpenses`
exactly. Since `knownExpenses = currentExpenses +
scheduledExpensesRemaining ≥ currentExpenses` always,
`Math.max(statisticalExpenses, knownExpenses)` would *always* resolve to
`knownExpenses` — silently turning "Sin proyección" into a projection
anyway, contradicting its own displayed label
(`components/dashboard/kpi-cards.tsx:13`). Explicitly skipping the floor for
this model keeps "Sin proyección" honest: literally today's totals, nothing
forward-looking, regardless of the scheduled-expenses toggle.

**Accepted trade-off.** Once `knownExpenses` exceeds `statisticalExpenses`,
the formula returns `knownExpenses` outright and stops adding any allowance
for further *unscheduled* spending for the rest of the month (groceries,
etc., that the statistical model would otherwise have priced in). This is
the necessary cost of using `max()` instead of addition to avoid
double-counting recurring costs — e.g. rent appearing both as a scheduled
entry and inside last month's statistical baseline. There's no reliable way
to separate "statistically-typical" from "one-off" spend without fragile
category-attribution heuristics, which was already ruled out for the
subscriptions question for the same reason. Documented here explicitly so
it reads as an intentional design choice, not a bug, if a user notices it.

**Computing `scheduledExpensesRemaining`.** Extend `getMonthlyTotals(year,
month)` (`lib/actions/transactions.ts:722`) with an `isProjected = false`
parameter instead of writing a parallel, copy-pasted function. This reuses
the exact same scope-filtering (`getDataScope()`, the admin/orphan-records
branch) and the `category:categories(is_savings_transfer)` join that
`aggregateGlobalTotals` depends on for transfer-exclusion — eliminating the
risk of the scheduled-totals path silently drifting from the real-totals
path. Call it with `isProjected: true` for the current month to get the
scheduled bucket. A scheduled row whose date has already passed but was
never confirmed or deleted still counts as "known" — the data model has no
"stale" concept to exclude it by.

**Unchanged.** `ProjectionModel`/`ProjectionSensitivity` types and the
`resolveProjectionModel`/`resolveProjectionSensitivity` validators in
`lib/projections.ts` keep their current shape — only how many times they're
read and applied changes (once, globally, instead of twice per-card).
`aggregateGlobalTotals` (`lib/account-balance-utils.ts`) is reused as-is,
unmodified.

### 3. Degenerate ratio → absolute ARS fallback

A hardcoded constant, `PROJECTION_DEGENERATE_RATE_THRESHOLD = 300` (percent),
lives in `lib/projections.ts` — not admin-configurable, since this is a
display-safety detail, not a financial-modeling choice.

When `income <= 0 || Math.abs(rate) > 300`, the card switches from
percentage to absolute ARS display. This check applies independently to the
big projected number (checked against `projectedIncome`) and the "a la
fecha" sub-value (checked against `currentIncome`) — one can be degenerate
while the other isn't (e.g. day 1 actual-to-date income is $0, but the
full-month projection is healthy).

- Gasto card in absolute mode → projected/actual ARS expense total.
- Ahorro card in absolute mode → projected/actual ARS surplus or deficit
  (`income − expenses`), signed, green/red per the existing color
  convention.
- Each card's existing "?" info tooltip gets updated copy explaining the
  fallback.

### 4. Timezone fix

Two distinct bugs, not one:

- `elapsedDays`/`daysInMonth` (page.tsx ~435), used directly in the
  proration formula.
- `currentYear`/`currentMonth`/`lastMonth`/`lastMonthYear` (page.tsx:332-336)
  — computed from the raw server clock *before* `userTimezone` is even
  resolved (it's fetched inside the same `Promise.all`, only available
  after it resolves at line 402), and used immediately to decide which
  month's data to query at all (`getMonthlyTotals`, `getTopTransactionsByAmount`,
  `getYearlyTotals`, lines 366-371). Near a Buenos Aires midnight boundary
  (UTC-3) versus the server's UTC clock, this can fetch the wrong month's
  data entirely, not just miscount elapsed days. `scripts/validate-date-contract.mjs`
  doesn't catch this — it only flags `new Date(...)` calls whose argument
  contains the literal substring `transaction_date`.

**Fix**: pull `getSetting("user_timezone")` out of the big `Promise.all` and
`await` it first; derive `currentYear`/`currentMonth`/`elapsedDays` via
`getDateOnlyInTZ(new Date(), userTimezone)` (`lib/date-utils.ts:201`) →
`parseDateOnly(...)` (`lib/date-utils.ts:29`) before the rest of the
data-fetching proceeds. `daysInMonth` (`new Date(currentYear, currentMonth,
0).getDate()`) is pure calendar arithmetic on explicit numbers, not "now" —
no change needed there.

### 5. KPI card UI

- `components/dashboard/kpi-cards.tsx`: both cards read from one shared
  projection-config object (model, sensitivity, transfers,
  scheduled-expenses) instead of two independently-named per-card fields
  that would now always be identical.
- New badge: "Incluye gastos programados" (Sí/No), renders "No aplica" when
  model = Sin proyección.
- Absolute-mode rendering per §3.
- The existing "Modelo"/"Incluye transferencias" badges keep rendering
  per-card (duplicated but always identical post-unification) — simplest,
  lowest-risk choice for this pass; no card-layout consolidation.

## Testing

- Extend `lib/projections.test.ts`: floor formula (statistical wins / known
  wins / tie), `actual_to_date` exemption, degenerate-threshold switch,
  unified model resolution.
- `pnpm lint:dates` after the timezone change.
- Manual dashboard QA across scenarios (healthy income, near-zero income,
  scheduled expenses present/absent, transfers toggle on/off, `actual_to_date`
  model) — deferred to implementation/QA, needs seeded local data.

## File-by-file impact

- `lib/projections.ts` — degenerate threshold constant; expense floor logic.
- `lib/projections.test.ts` — new test cases.
- `lib/actions/transactions.ts` — `getMonthlyTotals` gains an `isProjected`
  parameter.
- `app/(dashboard)/page.tsx` — timezone-sequencing fix, unified settings
  reads, single `projectedIncome`/`projectedExpenses` computation,
  degenerate-display logic.
- `components/dashboard/kpi-cards.tsx` — shared config prop, new badge,
  absolute-mode rendering.
- `components/configuracion/settings-projections.tsx` — rewritten around
  the four unified global settings.
- `supabase/migrations/<timestamp>_projection_settings_global.sql` — new
  migration.
- `docs/04-development-guide.md` — update the stale "Claves de Proyecciones
  (actuales)" section to match.
