# Saldo Actual — Cumulative Running Balance Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a "Saldo Actual" KPI (cumulative running balance from first recorded transaction to today) to the dashboard, and a "Saldo arrastrado" row to the monthly balance table showing how the running total evolves across months.

**Architecture:** A new `getCumulativeBalance(params?)` server action in `lib/actions/transactions.ts` queries all non-projected transactions with an optional date ceiling, running them through the existing `aggregateTotals()` helper. Two pure utility functions extracted to `lib/cumulative-balance-utils.ts` handle the math and are unit-tested. The dashboard page and monthly balance page each call the action once, passing results down to their respective display components.

**Tech Stack:** Next.js App Router (Server Components + Server Actions), Supabase PostgREST, Vitest, shadcn/ui Card, Tailwind CSS v4, TypeScript strict.

---

## File Map

| File | Action | Responsibility |
|---|---|---|
| `lib/cumulative-balance-utils.ts` | **Create** | Pure math helpers + `CurrencyBalance` type — no Supabase, fully testable |
| `lib/cumulative-balance-utils.test.ts` | **Create** | Vitest tests for both helpers |
| `lib/actions/transactions.ts` | **Modify** | Add `getCumulativeBalance()` server action |
| `app/(dashboard)/page.tsx` | **Modify** | Add `getCumulativeBalance()` to Promise.all, pass result to KPICards |
| `components/dashboard/kpi-cards.tsx` | **Modify** | Add `cumulativeBalance` prop + "Saldo Actual" card (first in grid) |
| `app/(dashboard)/balance-mensual/page.tsx` | **Modify** | Add `getCumulativeBalance({ upToDate })` parallel call, pass carry-in to table |
| `components/balance/monthly-balance-table.tsx` | **Modify** | Add `carryInBalance` prop + "Saldo arrastrado" row below "Balance del Mes" |

No DB migrations required — reads the existing `transactions` table.

---

## Task 1: Pure utility helpers + tests

**Files:**
- Create: `lib/cumulative-balance-utils.ts`
- Create: `lib/cumulative-balance-utils.test.ts`

### Background

`aggregateTotals()` in `lib/actions/transactions.ts` returns an object with `.income`, `.expense`, `.transfer_deducting` (each `{ ars, usd_oficial, usd_crypto }`). The cumulative balance formula is `income − expense − transfer_deducting` per currency — fixed, no toggles. The monthly balance table needs a prefix-sum helper that takes a carry-in value and an array of monthly deltas, returning the running total after each month.

---

- [ ] **Step 1: Write the failing tests**

Create `lib/cumulative-balance-utils.test.ts`:

```ts
import { describe, expect, it } from "vitest"
import { computeNetBalance, computeRunningBalances } from "./cumulative-balance-utils"

const zero = { ars: 0, usd_oficial: 0, usd_crypto: 0 }

describe("computeNetBalance", () => {
  it("returns zero when all inputs are zero", () => {
    expect(computeNetBalance({ income: zero, expense: zero, transfer_deducting: zero })).toEqual(zero)
  })

  it("subtracts expense and transfer_deducting from income per currency", () => {
    expect(
      computeNetBalance({
        income:               { ars: 100_000, usd_oficial: 500, usd_crypto: 200 },
        expense:              { ars:  40_000, usd_oficial: 200, usd_crypto:  80 },
        transfer_deducting:   { ars:  10_000, usd_oficial:  50, usd_crypto:  20 },
      }),
    ).toEqual({ ars: 50_000, usd_oficial: 250, usd_crypto: 100 })
  })

  it("returns negative values when expenses exceed income", () => {
    expect(
      computeNetBalance({
        income:             { ars: 10_000, usd_oficial: 0, usd_crypto: 0 },
        expense:            { ars: 15_000, usd_oficial: 0, usd_crypto: 0 },
        transfer_deducting: zero,
      }),
    ).toEqual({ ars: -5_000, usd_oficial: 0, usd_crypto: 0 })
  })
})

describe("computeRunningBalances", () => {
  it("returns empty array for empty deltas", () => {
    expect(computeRunningBalances(zero, [])).toEqual([])
  })

  it("starts from carryIn and accumulates each delta", () => {
    const carryIn = { ars: 50_000, usd_oficial: 0, usd_crypto: 0 }
    const deltas = [
      { ars: 10_000, usd_oficial: 0, usd_crypto: 0 },
      { ars: -5_000, usd_oficial: 0, usd_crypto: 0 },
      { ars: 20_000, usd_oficial: 0, usd_crypto: 0 },
    ]
    expect(computeRunningBalances(carryIn, deltas)).toEqual([
      { ars: 60_000, usd_oficial: 0, usd_crypto: 0 },
      { ars: 55_000, usd_oficial: 0, usd_crypto: 0 },
      { ars: 75_000, usd_oficial: 0, usd_crypto: 0 },
    ])
  })

  it("handles multi-currency independently", () => {
    const carryIn = { ars: 1_000, usd_oficial: 100, usd_crypto: 50 }
    const deltas = [{ ars: -500, usd_oficial: 200, usd_crypto: -10 }]
    expect(computeRunningBalances(carryIn, deltas)).toEqual([
      { ars: 500, usd_oficial: 300, usd_crypto: 40 },
    ])
  })
})
```

- [ ] **Step 2: Run tests — expect FAIL (module not found)**

```bash
cd /home/luxsolari/Code/v0-libro-gas-fin && pnpm test 2>&1 | grep -A5 "cumulative-balance"
```

Expected: `Error: Cannot find module './cumulative-balance-utils'`

- [ ] **Step 3: Create `lib/cumulative-balance-utils.ts`**

```ts
export interface CurrencyBalance {
  ars: number
  usd_oficial: number
  usd_crypto: number
}

export function computeNetBalance(totals: {
  income: CurrencyBalance
  expense: CurrencyBalance
  transfer_deducting: CurrencyBalance
}): CurrencyBalance {
  return {
    ars: totals.income.ars - totals.expense.ars - totals.transfer_deducting.ars,
    usd_oficial: totals.income.usd_oficial - totals.expense.usd_oficial - totals.transfer_deducting.usd_oficial,
    usd_crypto: totals.income.usd_crypto - totals.expense.usd_crypto - totals.transfer_deducting.usd_crypto,
  }
}

export function computeRunningBalances(
  carryIn: CurrencyBalance,
  deltas: CurrencyBalance[],
): CurrencyBalance[] {
  const result: CurrencyBalance[] = []
  let running = { ...carryIn }
  for (const delta of deltas) {
    running = {
      ars: running.ars + delta.ars,
      usd_oficial: running.usd_oficial + delta.usd_oficial,
      usd_crypto: running.usd_crypto + delta.usd_crypto,
    }
    result.push({ ...running })
  }
  return result
}
```

- [ ] **Step 4: Run tests — expect PASS**

```bash
cd /home/luxsolari/Code/v0-libro-gas-fin && pnpm test 2>&1 | tail -10
```

Expected: all tests pass (existing 53 + 7 new = 60 total).

- [ ] **Step 5: Commit**

```bash
git add lib/cumulative-balance-utils.ts lib/cumulative-balance-utils.test.ts
git commit -m "feat: add cumulative balance utility helpers with tests"
```

---

## Task 2: `getCumulativeBalance` server action

**Files:**
- Modify: `lib/actions/transactions.ts`

### Background

`lib/actions/transactions.ts` starts with `"use server"` and imports `createClient`, `getDataScope`, `getCurrentProfile`, `DELETED_USER_PLACEHOLDER_ID`, `getShowOrphanedRecords` — all already imported. `aggregateTotals()` is a private function at line 36. The new action mirrors the structure of `getMonthlyTotals` (line 489) but removes the `year`/`month` filter and adds an optional `upToDate` date ceiling. When `upToDate` is absent, also fetch `firstTransactionDate` with a separate lightweight query.

---

- [ ] **Step 1: Add `getCumulativeBalance` at the end of `lib/actions/transactions.ts`**

Add this export after `getYearlyTotals`:

```ts
export async function getCumulativeBalance(params?: { upToDate?: string }): Promise<{
  success: boolean
  data?: {
    balance: { ars: number; usd_oficial: number; usd_crypto: number }
    firstTransactionDate: string | null
  }
  error?: string
}> {
  try {
    const supabase = await createClient()
    const scope = await getDataScope()

    let query = supabase
      .from("transactions")
      .select(`
        transaction_type,
        amount_ars,
        amount_usd_oficial,
        amount_usd_crypto,
        is_balance_deducting,
        category:categories(is_savings_transfer)
      `)
      .eq("is_projected", false)

    if (params?.upToDate) {
      query = query.lt("transaction_date", params.upToDate)
    }

    if (scope === "mine") {
      const currentProfile = await getCurrentProfile()
      if (currentProfile) {
        if (currentProfile.role === "admin" && (await getShowOrphanedRecords())) {
          query = query.or(`created_by.eq.${currentProfile.id},created_by.eq.${DELETED_USER_PLACEHOLDER_ID}`)
        } else {
          query = query.eq("created_by", currentProfile.id)
        }
      }
    }

    const { data, error } = await query

    if (error) {
      logServerError("Error fetching cumulative balance:", error)
      return { success: false, error: error.message }
    }

    const typedData = (data || []) as unknown as Array<{
      transaction_type: TransactionType
      amount_ars: number | null
      amount_usd_oficial: number | null
      amount_usd_crypto: number | null
      is_balance_deducting?: boolean | null
      category: { is_savings_transfer: boolean } | null
    }>

    const transformedData = typedData.map((t) => ({
      transaction_type: t.transaction_type,
      amount_ars: t.amount_ars,
      amount_usd_oficial: t.amount_usd_oficial,
      amount_usd_crypto: t.amount_usd_crypto,
      is_balance_deducting: t.is_balance_deducting,
      is_savings_transfer: t.category?.is_savings_transfer || false,
    }))

    const totals = aggregateTotals(transformedData)

    const balance = {
      ars: totals.income.ars - totals.expense.ars - totals.transfer_deducting.ars,
      usd_oficial: totals.income.usd_oficial - totals.expense.usd_oficial - totals.transfer_deducting.usd_oficial,
      usd_crypto: totals.income.usd_crypto - totals.expense.usd_crypto - totals.transfer_deducting.usd_crypto,
    }

    // Only fetch firstTransactionDate when no upToDate ceiling (dashboard use case)
    let firstTransactionDate: string | null = null
    if (!params?.upToDate) {
      const { data: firstRow } = await supabase
        .from("transactions")
        .select("transaction_date")
        .eq("is_projected", false)
        .order("transaction_date", { ascending: true })
        .limit(1)
        .single()
      firstTransactionDate = firstRow?.transaction_date ?? null
    }

    return { success: true, data: { balance, firstTransactionDate } }
  } catch (error: unknown) {
    logServerError("Error fetching cumulative balance:", error)
    return { success: false, error: "Error al calcular saldo acumulado" }
  }
}
```

- [ ] **Step 2: Verify TypeScript compiles cleanly**

```bash
cd /home/luxsolari/Code/v0-libro-gas-fin && npx tsc --noEmit 2>&1 | grep "cumulative-balance\|transactions.ts" | head -20
```

Expected: no output (no errors).

- [ ] **Step 3: Run full test suite**

```bash
cd /home/luxsolari/Code/v0-libro-gas-fin && pnpm test 2>&1 | tail -10
```

Expected: all tests pass.

- [ ] **Step 4: Commit**

```bash
git add lib/actions/transactions.ts
git commit -m "feat: add getCumulativeBalance server action"
```

---

## Task 3: Dashboard KPI card — "Saldo Actual"

**Files:**
- Modify: `app/(dashboard)/page.tsx`
- Modify: `components/dashboard/kpi-cards.tsx`

### Background

`app/(dashboard)/page.tsx` line 324 has a large `Promise.all` destructuring ~20 items. Add `getCumulativeBalance()` as item after `assetsResult` (currently index 8). The KPI grid is `lg:grid-cols-5` (line 157 of kpi-cards.tsx). Adding a 6th card changes the grid — use `lg:grid-cols-3 xl:grid-cols-6` to keep it responsive. The new card goes first (leftmost). The `KPICard` sub-component accepts `subtitle` as `React.ReactNode`, so the three-currency stacked layout fits there.

The existing `formatCurrency` in `KPICards` formats ARS. Add a second formatter for USD values (2 decimal places, no ARS symbol).

---

- [ ] **Step 1: Add `getCumulativeBalance` import to `app/(dashboard)/page.tsx`**

On line 11, the import from `@/lib/actions/transactions` already exists. Add `getCumulativeBalance` to it:

```ts
import { getTopTransactionsByAmount, getTransactions, getMonthlyTotals, getYearlyTotals, getCumulativeBalance } from "@/lib/actions/transactions"
```

- [ ] **Step 2: Add `getCumulativeBalance()` to the Promise.all in `app/(dashboard)/page.tsx`**

Find the Promise.all destructuring (around line 324). Add `cumulativeResult` right after `assetsResult`:

```ts
  const [
    recentTransactions,
    topTransactions,
    currentMonthTotals,
    lastMonthTotals,
    yearlyTotals,
    initialExchangeRatesResult,
    exchangeHistoryResult,
    cryptoHistoryResult,
    assetsResult,
    cumulativeResult,          // ← new
    lastVerazCheck,
    verazIntervalSetting,
    savingsProjectionModelSetting,
    legacySavingsIncomeProjectionModelSetting,
    expenseKpiProjectionModelSetting,
    expenseProjectionIncludeTransfersSetting,
    savingsProjectionIncludeTransfersSetting,
    projectionSensitivitySetting,
    refreshIntervalSetting,
    trackedCryptosSetting,
    customCryptosSetting,
    userTimezoneSetting,
  ] = await Promise.all([
    getTransactions({ limit: 5 }),
    getTopTransactionsByAmount({ limit: 5, month: currentMonth, year: currentYear }),
    getMonthlyTotals(currentYear, currentMonth),
    getMonthlyTotals(lastMonthYear, lastMonth),
    getYearlyTotals(currentYear),
    getLatestExchangeRates(),
    getExchangeRateHistory(5000),
    getCryptoPriceHistory(5000),
    getAssets(),
    getCumulativeBalance(),     // ← new (index 9, matches cumulativeResult above)
    getSetting("ultimo_veraz"),
    getSetting("veraz_interval_days"),
    getSetting("savings_projection_model"),
    getSetting("savings_projection_income_model"),
    getSetting("expense_projection_model"),
    getSetting("expense_projection_include_transfers"),
    getSetting("savings_projection_include_transfers"),
    getSetting("projection_sensitivity"),
    getSetting("rates_refresh_interval"),
    getSetting("tracked_cryptos"),
    getSetting("custom_cryptos"),
    getSetting("user_timezone"),
  ])
```

- [ ] **Step 3: Build `cumulativeBalance` data and pass to `<KPICards>`**

Find the `kpiData` object (around line 473) and add a `cumulativeBalance` variable nearby:

```ts
  const cumulativeBalance = cumulativeResult.success && cumulativeResult.data
    ? cumulativeResult.data
    : null
```

Then find the `<KPICards data={kpiData} />` call (around line 658) and add the new prop:

```tsx
<KPICards data={kpiData} cumulativeBalance={cumulativeBalance} />
```

- [ ] **Step 4: Add `cumulativeBalance` prop and "Saldo Actual" card to `components/dashboard/kpi-cards.tsx`**

Add `Landmark` to the lucide imports at line 5:

```ts
import { TrendingUp, TrendingDown, Wallet, PiggyBank, ArrowUpRight, ArrowDownRight, CircleHelp, Landmark } from "lucide-react"
```

Also add `formatDateOnlyCompactAR` import:

```ts
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
```

Extend `KPICardsProps` interface (currently starting around line 126) to add the new prop:

```ts
interface KPICardsProps {
  data: {
    totalIncome: number
    totalExpenses: number
    projectionBaseCurrentExpenses: number
    projectedExpenses: number
    projectedExpenseRate: number
    currentExpenseRate: number
    expenseKpiProjectionModel: ProjectionModel
    expenseProjectionIncludesTransfers: boolean
    savingsProjectionModel: ProjectionModel
    savingsProjectionIncludesTransfers: boolean
    balance: number
    savingsRateActual: number
    savingsRateProjected: number
    incomeChange: number | null
    expenseChange: number | null
  }
  cumulativeBalance?: {
    balance: { ars: number; usd_oficial: number; usd_crypto: number }
    firstTransactionDate: string | null
  } | null
}
```

Update the function signature:

```ts
export function KPICards({ data, cumulativeBalance }: KPICardsProps) {
```

Add a USD formatter inside the function body, after the existing `formatCurrency`:

```ts
  const formatUSD = (value: number) =>
    new Intl.NumberFormat("es-AR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
```

Change the grid from `lg:grid-cols-5` to `lg:grid-cols-3 xl:grid-cols-6` (line 157):

```tsx
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
```

Insert the "Saldo Actual" card as the **first** item in the grid, before the existing "Balance del mes" card:

```tsx
      {/* Saldo Actual — cumulative running balance */}
      <KPICard
        title="Saldo Actual"
        titleHelp="Saldo acumulado desde el primer registro: suma de todos los ingresos menos egresos y transferencias que impactan balance, en todos los meses hasta hoy."
        value={cumulativeBalance ? formatCurrency(cumulativeBalance.balance.ars) : "—"}
        subtitle={
          cumulativeBalance ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">USD Of.</span>
                <span className="privacy-sensitive font-mono">
                  {formatUSD(cumulativeBalance.balance.usd_oficial)}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">USD Crypto</span>
                <span className="privacy-sensitive font-mono">
                  {formatUSD(cumulativeBalance.balance.usd_crypto)}
                </span>
              </div>
              <div className="text-[10px] text-muted-foreground">
                {cumulativeBalance.firstTransactionDate
                  ? `desde ${formatDateOnlyCompactAR(cumulativeBalance.firstTransactionDate)}`
                  : "sin registros"}
              </div>
            </div>
          ) : (
            <span className="text-muted-foreground text-xs">sin datos</span>
          )
        }
        icon={<Landmark className="h-5 w-5" />}
        variant="default"
        valueVariant={
          cumulativeBalance && cumulativeBalance.balance.ars < 0
            ? "expense"
            : cumulativeBalance && cumulativeBalance.balance.ars > 0
            ? "income"
            : "default"
        }
      />
```

- [ ] **Step 5: TypeScript check**

```bash
cd /home/luxsolari/Code/v0-libro-gas-fin && npx tsc --noEmit 2>&1 | grep -E "kpi-cards|page.tsx" | head -20
```

Expected: no output.

- [ ] **Step 6: Run test suite**

```bash
cd /home/luxsolari/Code/v0-libro-gas-fin && pnpm test 2>&1 | tail -8
```

Expected: all tests pass.

- [ ] **Step 7: Commit**

```bash
git add app/\(dashboard\)/page.tsx components/dashboard/kpi-cards.tsx
git commit -m "feat: add Saldo Actual KPI card to dashboard"
```

---

## Task 4: Monthly balance — "Saldo arrastrado" row

**Files:**
- Modify: `app/(dashboard)/balance-mensual/page.tsx`
- Modify: `components/balance/monthly-balance-table.tsx`

### Background

`balance-mensual/page.tsx` currently calls only `getMonthlyBalanceByYear(selectedYear)`. Add `getCumulativeBalance({ upToDate: "${selectedYear}-01-01" })` in parallel. The `upToDate` uses exclusive `<` (see Task 2 implementation), so `"${selectedYear}-01-01"` returns everything before Jan 1 of the selected year — the carry-in balance entering that year.

`MonthlyBalanceTable` receives `months: MonthlyBalance[]`. Each `month.totals` has `.income`, `.expenses`, `.deductingTransfers` (each with `ars`, `usd_oficial`, `usd_crypto`). Use `computeRunningBalances` from `lib/cumulative-balance-utils.ts` to compute prefix sums client-side.

The `MonthlyBalanceTable` currently renders the "Balance del Mes" row at line 89 of the component. The new "Saldo arrastrado" row goes directly after it, before the expense category rows.

The table already has a currency `Tabs` switcher (the `currency` state variable controls which currency column is active). The "Saldo arrastrado" row should use the same `currency` state.

---

- [ ] **Step 1: Update `app/(dashboard)/balance-mensual/page.tsx`**

Add the `getCumulativeBalance` import and parallel fetch:

```ts
import { getMonthlyBalanceByYear } from "@/lib/actions/balance"
import { getCumulativeBalance } from "@/lib/actions/transactions"
```

Replace the single `await getMonthlyBalanceByYear(selectedYear)` call with a parallel fetch:

```ts
  const [result, carryInResult] = await Promise.all([
    getMonthlyBalanceByYear(selectedYear),
    getCumulativeBalance({ upToDate: `${selectedYear}-01-01` }),
  ])
```

Derive `carryIn` and pass to the table:

```ts
  const carryIn = carryInResult.success && carryInResult.data
    ? carryInResult.data.balance
    : { ars: 0, usd_oficial: 0, usd_crypto: 0 }
```

Update the `<MonthlyBalanceTable>` call to pass the new prop:

```tsx
<MonthlyBalanceTable months={months} categories={categories} year={selectedYear} carryInBalance={carryIn} />
```

- [ ] **Step 2: Update `components/balance/monthly-balance-table.tsx`**

Add imports at the top of the file:

```ts
import { computeRunningBalances } from "@/lib/cumulative-balance-utils"
import type { CurrencyBalance } from "@/lib/cumulative-balance-utils"
```

Add `carryInBalance` to the `MonthlyBalanceTableProps` interface:

```ts
interface MonthlyBalanceTableProps {
  months: MonthlyBalance[]
  categories: Category[]
  year: number
  carryInBalance?: CurrencyBalance
}
```

Update the function signature:

```ts
export function MonthlyBalanceTable({ months, categories, year, carryInBalance }: MonthlyBalanceTableProps) {
```

Inside the function body, compute the running balances (add this before the `return`):

```ts
  const effectiveCarryIn = carryInBalance ?? { ars: 0, usd_oficial: 0, usd_crypto: 0 }

  const monthlyDeltas = months.map((month) => ({
    ars: month.totals.income.ars - month.totals.expenses.ars - month.totals.deductingTransfers.ars,
    usd_oficial: month.totals.income.usd_oficial - month.totals.expenses.usd_oficial - month.totals.deductingTransfers.usd_oficial,
    usd_crypto: month.totals.income.usd_crypto - month.totals.expenses.usd_crypto - month.totals.deductingTransfers.usd_crypto,
  }))

  const runningBalances = computeRunningBalances(effectiveCarryIn, monthlyDeltas)
```

Add the "Saldo arrastrado" row directly after the closing `</tr>` of the "Balance del Mes" row (the row with `border-b-4 border-border bg-muted/50`). The "Saldo arrastrado" row ends the summary header block:

```tsx
              {/* SALDO ARRASTRADO */}
              <tr className="border-b border-border/40 bg-muted/20 text-sm">
                <td className="sticky left-0 z-10 bg-muted/20 px-4 py-2 font-serif text-muted-foreground uppercase text-xs tracking-wide">
                  Saldo arrastrado
                </td>
                {runningBalances.map((rb, i) => {
                  const value = rb[currency]
                  const isPositive = value > 0
                  const isNegative = value < 0
                  const colorClass = isPositive ? "text-income" : isNegative ? "text-expense" : ""
                  return (
                    <td key={months[i].month} className={`privacy-sensitive px-4 py-2 text-right tabular-nums font-mono text-xs ${colorClass}`}>
                      {formatCurrency(value, currency)}
                    </td>
                  )
                })}
                <td className={`privacy-sensitive px-4 py-2 text-right tabular-nums font-mono text-xs ${
                  runningBalances.length > 0
                    ? runningBalances[runningBalances.length - 1][currency] > 0 ? "text-income"
                    : runningBalances[runningBalances.length - 1][currency] < 0 ? "text-expense" : ""
                    : ""
                }`}>
                  {runningBalances.length > 0
                    ? formatCurrency(runningBalances[runningBalances.length - 1][currency], currency)
                    : formatCurrency(effectiveCarryIn[currency], currency)}
                </td>
              </tr>
```

- [ ] **Step 3: TypeScript check**

```bash
cd /home/luxsolari/Code/v0-libro-gas-fin && npx tsc --noEmit 2>&1 | grep -E "balance-mensual|monthly-balance" | head -20
```

Expected: no output.

- [ ] **Step 4: Run full test suite**

```bash
cd /home/luxsolari/Code/v0-libro-gas-fin && pnpm test 2>&1 | tail -8
```

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add app/\(dashboard\)/balance-mensual/page.tsx components/balance/monthly-balance-table.tsx
git commit -m "feat: add Saldo arrastrado row to monthly balance table"
```

---

## Task 5: Changelog + version bump

**Files:**
- Modify: `lib/changelog.ts`
- Modify: `package.json`
- Modify: `CHANGELOG.md`

### Background

This is a `feat:` branch — minor version bump per CLAUDE.md SemVer rules: `0.7.1 → 0.8.0`. The in-app changelog (`lib/changelog.ts`) needs a new entry at the top of the array with a creative Spanish title (see memory: release names must be witty, not literal descriptions). `CHANGELOG.md` follows Keep a Changelog format.

---

- [ ] **Step 1: Bump version in `package.json`**

Change `"version": "0.7.1"` to `"version": "0.8.0"`.

- [ ] **Step 2: Update `lib/changelog.ts`**

Change `APP_VERSION` to `"0.8.0"` and insert a new entry at the **top** of the `CHANGELOG` array:

```ts
export const APP_VERSION = "0.8.0"

export const CHANGELOG: ChangelogVersion[] = [
  {
    version: "0.8.0",
    date: "2026-06-13",
    title: "El Saldo de la Cuestión",
    description: "El dashboard ahora sabe cuánto tenés en total, no solo cómo te fue este mes. El nuevo KPI 'Saldo Actual' acumula toda la historia registrada; la tabla de balance mensual muestra el saldo arrastrado mes a mes.",
    changes: [
      {
        type: "new",
        title: "Saldo Actual en el dashboard",
        description: "KPI que muestra el saldo acumulado desde el primer registro hasta hoy, desglosado en ARS, USD Oficial y USD Crypto. Responde '¿cuánto tengo?' en lugar de '¿cómo me fue este mes?'.",
      },
      {
        type: "new",
        title: "Saldo arrastrado en balance mensual",
        description: "Nueva fila en la tabla de balance mensual que muestra el saldo acumulado al final de cada mes, considerando el arrastre de todos los períodos anteriores.",
      },
    ],
  },
  // ... existing entries follow
```

- [ ] **Step 3: Update `CHANGELOG.md`**

Add a new section after `## [Unreleased]`:

```markdown
## [0.8.0] - 2026-06-13

### Added
- "Saldo Actual" KPI card on the dashboard: cumulative running balance from the first recorded transaction to today, shown as ARS + USD Oficial + USD Crypto stacked. Subtitle shows the date of the first recorded transaction for transparency.
- "Saldo arrastrado" row in the monthly balance table: prefix-sum of monthly balances starting from the carry-in value at the beginning of the selected year, showing the running position at the end of each month column.
- `getCumulativeBalance(params?)` server action in `lib/actions/transactions.ts`: queries all non-projected transactions up to an optional date ceiling, respects data-scope filter.
- `lib/cumulative-balance-utils.ts`: pure utility functions `computeNetBalance` and `computeRunningBalances` (7 unit tests).
```

- [ ] **Step 4: Run tests one final time**

```bash
cd /home/luxsolari/Code/v0-libro-gas-fin && pnpm test 2>&1 | tail -8
```

Expected: all tests pass.

- [ ] **Step 5: Commit**

```bash
git add lib/changelog.ts package.json CHANGELOG.md
git commit -m "chore: bump version to 0.8.0 (El Saldo de la Cuestión)"
```
