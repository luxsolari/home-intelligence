# Dashboard KPI Row Layout Rework

**Date:** 2026-08-15
**Status:** Draft — pending review

## Problem

The dashboard summary row (`components/dashboard/kpi-cards.tsx`) renders six
cards in a single `xl:grid-cols-6` grid. The result reads as broken regardless
of viewport width. Four confirmed structural causes:

- **Forced equal height over unequal content.** `auto-rows-fr`
  (`kpi-cards.tsx:168`) stretches every card to the tallest. "Ahorro estimado"
  carries four badge rows; "Ingresos del mes" carries a title and a number.
  Ingresos gets stretched to match, and `mt-auto` on the change row
  (`kpi-cards.tsx:106`) pins "+26.54% variación" to the floor — producing a
  large empty void mid-card.
- **Three card anatomies in one costume.** `SaldoActualCard` is a mini-panel
  (nested bordered breakdown box, two currency rows, footer). Ahorro/Gasto are
  label+badge spec sheets. Balance/Ingresos/Gastos are plain KPIs. Identical
  shell, three densities.
- **Width starvation.** At six columns each card gets ~250px on a 1650px
  screen. `$ 4.148.873,49` at `text-2xl` with `whitespace-nowrap` does not
  fit, which is why `SaldoActualCard` already cheats down to `text-xl` +
  `break-words` (`saldo-actual-card.tsx:76`) while its five siblings stay at
  `text-2xl`. Values share neither size nor baseline.
- **Hardcoded title line breaks.** Three of six titles carry a literal
  `<br />` (`kpi-cards.tsx:180, 196, 210`); the other three do not. Half the
  row has two-line titles, so no value baseline aligns across the row.

Underlying all of it: **the row presents six metrics but contains four.**
"Ahorro estimado" and "Gasto estimado" are one ratio rendered twice.

## The projection redundancy

`page.tsx:490-493` computes both rates from the same operands:

```
projectedExpenseRate  = calculateExpenseRate(projectedIncome, projectedExpenses)
savingsRateProjected  = calculateSavingsRate(projectedIncome, projectedExpenses)

calculateSavingsRate(I, E) = (I - E) / I * 100
calculateExpenseRate(I, E) =       E / I * 100
```

Their sum is `I/I = 100%` for every possible input. The same holds for the
actuals pair (`currentIncome`, `currentExpensesForProjection`). This is an
algebraic identity, not a data coincidence — there is no state in which the
two cards disagree.

This is deliberate. The 2026-08-07 projection rework resolved the earlier
per-card-model confusion by having both cards read one shared,
admin-controlled config (`2026-08-07-projection-kpis-rework-design.md:246`).
Merging the two cards makes the UI reflect that decision rather than
contradicting it.

Cost of the duplication today: the two tallest cards in the row each render an
independent copy of the identical three-badge metadata stack (Modelo /
Incluye transferencias / Incluye gastos programados), and they are what sets
the row height that empties out everyone else.

## Goals

- One coherent visual system across the row: one value type scale, one
  baseline, one title line count.
- Remove the forced-height void without abandoning equal-height cards.
- Eliminate the projection duplication, including its duplicated degenerate
  branch.
- Optimize the wide-desktop case (~1650px) first; degrade gracefully.

## Non-goals

- **No changes to projection math.** `lib/projections.ts` and the
  `page.tsx` computation block are untouched. `KPICardsProps.data` keeps its
  exact current shape.
- **No changes to any other dashboard widget.** Exchange rates, recent
  transactions, top transactions, net worth, accounts summary are out of
  scope.
- **No new settings.** The projection config remains admin-controlled exactly
  as the 2026-08-07 spec established.

## Design

### Layout: two tiers

Replaces the single `grid gap-4 auto-rows-fr md:grid-cols-2 lg:grid-cols-3
xl:grid-cols-6`.

**Tier 1** — `grid gap-4 auto-rows-fr md:grid-cols-2
lg:grid-cols-[1.5fr_1fr_1fr]`:

| Slot | Card | Kind |
|---|---|---|
| 1 (hero, 1.5fr) | Saldo Actual | a level |
| 2 (1fr) | Balance del mes | a period result |
| 3 (1fr) | Proyección de cierre | a forecast |

**Tier 2** — a single `Card` containing a two-up divided strip,
`grid-cols-2` at **every** breakpoint including mobile: Ingresos left, Gastos
right, separated by a `w-px bg-border` divider.

At 1650px tier 1 resolves to roughly 490 / 330 / 330px. All three fit
`$ 4.148.873,49` at `text-2xl` with `whitespace-nowrap`, so the `text-xl` +
`break-words` exception in `saldo-actual-card.tsx:76` is removed and every
hero value shares one size and one baseline.

`auto-rows-fr` is retained. It stops causing harm because the three tier-1
cards now carry comparable content volume — equal height becomes a fact
rather than a stretch.

### Why this tiering

Ingresos and Gastos are the components that feed Balance del mes. Rendering
them at equal weight with the figure they produce is what makes the row read
as a flat pile of unrelated numbers. The strip encodes the relationship.

The three tier-1 cards are the three genuinely distinct kinds of statement the
dashboard makes: where you stand, what this month did, where this month lands.

### Components

Four files. No server-side or data-layer changes.

| File | Change |
|---|---|
| `components/dashboard/kpi-cards.tsx` | Becomes the two-tier composition root. Retains `KPICard`, now used only for Balance del mes. |
| `components/dashboard/projection-card.tsx` | **New.** Merged Ahorro/Gasto projection card. |
| `components/dashboard/metric-strip.tsx` | **New.** The Ingresos \| Gastos ledger strip. |
| `components/dashboard/saldo-actual-card.tsx` | Value typography aligned to `KPICard`; keeps USD rows and breakdown box. |

#### `KPICard` changes

- Remove all hardcoded `<br />` from titles. "(a la fecha)" moves into the
  existing `titleHelp` tooltip. Every title is one line.
- Remove the `mt-auto` footer push. With comparable content the footer no
  longer needs to be floored, and flooring is what created the void.
- Value typography fixed at `text-2xl` + `whitespace-nowrap` +
  `[font-variant-numeric:tabular-nums]`. Tabular numerals matter here: without
  them, digit-width variation breaks the vertical alignment the tiering is
  meant to establish.

#### `ProjectionCard`

Top to bottom:

1. Title "Proyección de cierre" + `CircleHelp` tooltip.
2. **Projected split bar** — a 100%-width horizontal bar, `h-2`, split
   ahorro (`bg-income`) / gasto (`bg-expense`).
3. The two percentages labelled beneath, in their respective colors.
4. **Actuals split bar** — the same bar at `h-1`, labelled "a la fecha",
   showing `savingsRateActual` / `currentExpenseRate`. Rendering it as a
   second, thinner bar directly below makes forecast-vs-actual drift a direct
   visual comparison rather than a two-number diff.
5. **One config chip line** — `EXTRAPOLACIÓN · +TRANSF · +PROGRAM`, derived
   from `projectionModel`, `projectionIncludesTransfers`,
   `projectionIncludesScheduledExpenses`. Replaces six label+badge rows.

The full prose describing what each config setting means moves into the
tooltip, merged from the two existing `titleHelp` strings
(`kpi-cards.tsx:224` and `:275`), which are already near-identical.

When `projectionModel === "actual_to_date"`, the scheduled-expenses chip is
omitted entirely rather than rendering a "No aplica" chip — the current
three-state badge exists only because the badge row had a fixed slot to fill.

#### Edge case: degenerate projection

`isProjectionDegenerate` (`lib/projections.ts:95`) is true when
`income <= 0` or `|rate| > PROJECTION_DEGENERATE_RATE_THRESHOLD`. There is no
meaningful 100% to split.

Rule: **the bar is replaced by two stacked currency amounts** —
`projectedSavingsAmount` and `projectedExpenses` — with the same labels and
the same colors. The card keeps its structure; only the bar swaps out. The
actuals row follows the same rule independently, driven by
`actualIsDegenerate`.

This collapses a branch that is currently duplicated at `kpi-cards.tsx:226`
and `:277` into one place.

#### Edge case: overspend

`calculateSavingsRate` returns negative when expenses exceed income, so
`projectedExpenseRate` can exceed 100%. This is a real month, not an error
state, and the degenerate guard does not catch it until the rate crosses the
threshold.

Rule: **the bar clamps to 100% expense-colored** and the ahorro label shows
the true negative percentage in `text-expense` (e.g. `ahorro −12,40%`). The
bar communicates "all of it and then some"; the label carries the precision.
No overflow rendering, no bar segment wider than its track.

#### `MetricStrip`

One `Card`, `grid-cols-2`, divider between halves. Each half is a baseline-
aligned row: label, value, change percentage. No icon squares — at strip
height an icon would dominate the row and force it taller than its content
needs.

Values use the same `tabular-nums` treatment as tier 1 but at `text-base`,
establishing the tier-2 type step.

### Icons

Tier 1 keeps the existing 40×40 icon squares (`Landmark`, `Wallet`,
`TrendingDown`). Tier 2 has none. The icon square becomes a tier marker rather
than decoration applied uniformly.

### Responsive behavior

| Breakpoint | Tier 1 | Tier 2 |
|---|---|---|
| `< md` | 1 column, stacked | 2 columns (unchanged) |
| `md` | 2 columns | 2 columns |
| `lg` and up | `1.5fr 1fr 1fr` | 2 columns |

The strip stays two-up at every width. It is short enough to survive narrow
viewports, and keeping it horizontal preserves the "these two are a pair"
reading on phone, where stacking would dissolve it back into the flat-pile
problem this design exists to fix.

## Testing

- `pnpm lint` and `pnpm test` pass.
- `pnpm lint:dates` — no date handling is touched, but `SaldoActualCard`
  imports `formatDateOnlyCompactAR`, so the contract check should be run.
- Visual verification via the dev server across the full spectrum: wide
  desktop (~1650px), laptop (~1280px), tablet (~768px), mobile (~375px).
- Manual state checks, since these are not unit-testable render branches:
  degenerate projection, overspend (expense rate > 100%), negative Saldo
  Actual, `actual_to_date` model (chip omission), and privacy mode on
  (every value keeps its `privacy-sensitive` class).

## Release

Ships as `feat:` — minor bump `0.25.0 → 0.26.0`:

- `lib/changelog.ts` — bump `APP_VERSION`, add entry at top of `CHANGELOG`
- `package.json` — sync `version`
- `CHANGELOG.md` — entry under a new version heading
