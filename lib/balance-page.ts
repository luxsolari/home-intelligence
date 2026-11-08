import { getDataScope } from "@/features/settings/actions"
import type { AnnualBalance, MonthlyBalance } from "@/features/balances/types"
import type { GlobalTotals } from "@/lib/money-utils"
import { createClient } from "@/lib/supabase/server"
import { parsePeriodDiagnostics, type PeriodDiagnostics } from "@/features/dashboard/period-diagnostics"
import type { Account, Category } from "@/lib/types"
import { deriveDashboardInvestment, type DashboardInvestmentInput } from "@/features/investments/dashboard-snapshot"
import { parseDateOnly } from "@/lib/date-utils"
import { parseDiagnostics, shouldFetchDiagnostics, type Diagnostics } from "@/features/dashboard/partial-diagnostics"

type Currency = "ars" | "usd_oficial" | "usd_crypto"
type Money = Record<Currency, number>
type Completeness = Record<Currency, boolean>
export type MonthlyClosing = { balance: Money; partial: Completeness; future: boolean }
type Period = "current" | "previous" | "scheduled" | "year"
type PeriodRow = {
  name: Period; currency: Currency; income: number; expense: number; transfer: number; balance: number
  non_savings_income: number; non_savings_expense: number; non_savings_balance: number
  partial?: boolean
}
type DashboardPeriodTotals = GlobalTotals & { partial: Completeness }
type MonthRow = { partial?: boolean; month: string; currency: Currency; income: number; expenses: number; transfers: number; adjustment: number }
type CategoryRow = { partial?: boolean; month: string; category_id: string; currency: Currency; amount: number | null }
type AccountMonth = { id: string; month: string; amount: number }
type YearRow = { partial?: boolean; year: number; currency: Currency; income: number; expenses: number; transfers: number; adjustment: number; opening_adjustment: number }
type YearCategoryRow = { partial?: boolean; year: number; category_id: string; currency: Currency; amount: number | null }
type Snapshot = {
  reference_date: string
  periods: PeriodRow[]
  cumulative: Array<{ currency: Currency; balance: number; partial: boolean; carry_in: number; carry_in_partial: boolean }>
  monthly_closings: Array<{ label: string; day: string; currency: Currency; balance: number; partial: boolean; future: boolean }>
  first_transaction_date: string | null
  undated_income_expense: Completeness
  undated_transfer: Completeness
  accounts: Account[]
  account_balances: Record<string, number>
  account_balance_known: Record<string, boolean>
  account_months: AccountMonth[]
  categories: Category[]
  report_months: MonthRow[]
  report_categories: CategoryRow[]
  report_years: YearRow[]
  report_year_categories: YearCategoryRow[]
  investment: DashboardInvestmentInput | null
}

const completeness = (): Completeness => ({ ars: false, usd_oficial: false, usd_crypto: false })
const money = (): Money => ({ ars: 0, usd_oficial: 0, usd_crypto: 0 })
const totals = (): DashboardPeriodTotals => ({
  income: money(), expense: money(), transfer: money(), transfer_deducting: money(),
  transfer_deducting_non_savings: money(), balance: money(), partial: completeness(),
})

export async function getBalancePageSnapshot(requestedYear: number | null, requestedMonth: number | null, includeInvestment = false) {
  if (!(requestedYear === null && requestedMonth === null) && (requestedYear === null || requestedMonth === null || !Number.isInteger(requestedYear) || requestedYear < 1 || requestedYear > 9998 || !Number.isInteger(requestedMonth) || requestedMonth < 1 || requestedMonth > 12)) {
    throw new Error("La fecha no es válida")
  }
  const scope = await getDataScope()
  const supabase = await createClient()
  if (scope === "mine") {
    const { data: auth, error: authError } = await supabase.auth.getUser()
    if (authError || !auth.user) throw new Error("No se pudo identificar tu sesión")
  }
  const { data, error } = await supabase.rpc("balance_page_snapshot", { p_year: requestedYear, p_month: requestedMonth, p_mine: scope === "mine", p_include_investments: includeInvestment })
  if (error) throw error
  if (!data || !Array.isArray(data.periods) || !Array.isArray(data.cumulative) || !Array.isArray(data.accounts)
    || !data.account_balances || !data.account_balance_known || !data.undated_income_expense || !data.undated_transfer || !Array.isArray(data.monthly_closings) || !Array.isArray(data.account_months) || !Array.isArray(data.categories)
    || !Array.isArray(data.report_months) || !Array.isArray(data.report_categories)
    || !Array.isArray(data.report_years) || !Array.isArray(data.report_year_categories)) {
    throw new Error("No se pudieron calcular los saldos")
  }
  const snapshot = data as Snapshot
  const referenceParts = typeof snapshot.reference_date === "string" ? parseDateOnly(snapshot.reference_date) : null
  if (!referenceParts || referenceParts.year < 1 || referenceParts.year > 9998) throw new Error("No se pudo verificar la fecha del hogar")
  const year = requestedYear ?? referenceParts.year
  if (includeInvestment && snapshot.investment?.future_event_review === true) {
    throw new Error("Inversiones no disponibles: una cartera requiere revisión manual por operaciones futuras")
  }
  if (includeInvestment && snapshot.investment?.future_event_review !== false) {
    throw new Error("No se pudo verificar si las carteras requieren revisión manual")
  }
  if (includeInvestment && (!snapshot.investment || typeof snapshot.investment.cash_ars_partial !== "boolean"
    || typeof snapshot.investment.cash_usd_partial !== "boolean" || !Array.isArray(snapshot.investment.assets)
    || !Array.isArray(snapshot.investment.duals) || !Array.isArray(snapshot.investment.crypto_coins)
    || !Array.isArray(snapshot.investment.crypto_symbols) || !Array.isArray(snapshot.investment.market_quotes)
    || !Array.isArray(snapshot.investment.exchange_rates))) {
    throw new Error("No se pudieron calcular las inversiones")
  }
  const currencyKeys = new Set<Currency>(["ars", "usd_oficial", "usd_crypto"])
  const periodKeys = new Set<Period>(["current", "previous", "scheduled", "year"])
  const isNumber = (value: unknown) => typeof value === "number" && Number.isFinite(value)
  const periodPairs = new Set(snapshot.periods.map((row) => `${row.name}:${row.currency}`))
  const cumulativeCurrencies = new Set(snapshot.cumulative.map((row) => row.currency))
  const expectedMonths = new Set(Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`))
  const closingPairs = new Set(snapshot.monthly_closings.map((row) => `${row.label}:${row.currency}`))
  if ([...currencyKeys].some((currency) => typeof snapshot.undated_income_expense[currency] !== "boolean" || typeof snapshot.undated_transfer[currency] !== "boolean")
    || snapshot.monthly_closings.length !== 36 || closingPairs.size !== 36
    || snapshot.monthly_closings.some((row) => !expectedMonths.has(row.label) || !currencyKeys.has(row.currency) || !isNumber(row.balance) || typeof row.partial !== "boolean" || typeof row.future !== "boolean")
    || snapshot.periods.length !== 12 || periodPairs.size !== 12 || snapshot.cumulative.length !== 3 || cumulativeCurrencies.size !== 3
    || snapshot.periods.some((row) => !periodKeys.has(row.name) || !currencyKeys.has(row.currency)
      || (row.partial !== undefined && typeof row.partial !== "boolean")
      || [row.income, row.expense, row.transfer, row.balance, row.non_savings_income, row.non_savings_expense, row.non_savings_balance].some((value) => !isNumber(value)))
    || snapshot.cumulative.some((row) => !currencyKeys.has(row.currency) || !isNumber(row.balance) || !isNumber(row.carry_in) || typeof row.partial !== "boolean" || typeof row.carry_in_partial !== "boolean")
    || snapshot.accounts.some((account) => !Object.hasOwn(snapshot.account_balances, account.id) || !isNumber(snapshot.account_balances[account.id]) || typeof snapshot.account_balance_known[account.id] !== "boolean")) {
    throw new Error("No se pudieron calcular los saldos")
  }
  const periods: Record<Period, DashboardPeriodTotals> = { current: totals(), previous: totals(), scheduled: totals(), year: totals() }
  for (const row of snapshot.periods) {
    const target = periods[row.name]
    target.partial[row.currency] = row.partial === true
    target.income[row.currency] = Number(row.income)
    target.expense[row.currency] = Number(row.expense)
    target.transfer[row.currency] = Number(row.transfer)
    target.balance[row.currency] = Number(row.balance)
    target.transfer_deducting[row.currency] = Number(row.income) - Number(row.expense) - Number(row.balance)
    target.transfer_deducting_non_savings[row.currency] = Number(row.non_savings_income) - Number(row.non_savings_expense) - Number(row.non_savings_balance)
  }
  const balance = money()
  const carryIn = money()
  const balancePartial: Completeness = { ars: false, usd_oficial: false, usd_crypto: false }
  const carryInPartial: Completeness = { ars: false, usd_oficial: false, usd_crypto: false }
  for (const row of snapshot.cumulative) {
    balance[row.currency] = Number(row.balance)
    carryIn[row.currency] = Number(row.carry_in)
    balancePartial[row.currency] = row.partial
    carryInPartial[row.currency] = row.carry_in_partial
  }
  const monthlyClosings: Record<string, MonthlyClosing> = {}
  for (const row of snapshot.monthly_closings) {
    monthlyClosings[row.label] ??= { balance: money(), partial: { ars: false, usd_oficial: false, usd_crypto: false }, future: row.future }
    monthlyClosings[row.label].balance[row.currency] = row.balance
    monthlyClosings[row.label].partial[row.currency] = row.partial
  }
  const months: MonthlyBalance[] = Array.from({ length: 12 }, (_, index) => ({
    month: `${year}-${String(index + 1).padStart(2, "0")}`,
    partial: completeness(),
    categoryPartial: Object.fromEntries(snapshot.categories.map((category) => [category.id, completeness()])),
    categoryTotals: Object.fromEntries(snapshot.categories.map((category) => [category.id, money()])),
    totals: { expenses: money(), income: money(), transfers: money(), deductingTransfers: money() },
  }))
  const monthMap = new Map(months.map((item) => [item.month, item]))
  for (const row of snapshot.report_months) {
    const target = monthMap.get(row.month)
    if (!target) continue
    target.partial![row.currency] = row.partial === true
    target.totals.income[row.currency] = Number(row.income)
    target.totals.expenses[row.currency] = Number(row.expenses)
    target.totals.transfers[row.currency] = Number(row.transfers)
    target.totals.deductingTransfers[row.currency] = Number(row.adjustment)
  }
  for (const row of snapshot.report_categories) {
    const target = monthMap.get(row.month)?.categoryTotals[row.category_id]
    if (target) target[row.currency] = Number(row.amount)
    const flags = monthMap.get(row.month)?.categoryPartial?.[row.category_id]
    if (flags) flags[row.currency] = row.partial === true
  }
  const monthlyNets: Record<string, Record<string, number>> = {}
  for (const row of snapshot.account_months) {
    monthlyNets[row.id] ??= {}
    monthlyNets[row.id][row.month] = Number(row.amount)
  }
  const years: AnnualBalance[] = [year - 2, year - 1, year].map((value) => ({
    year: value,
    partial: completeness(),
    categoryPartial: Object.fromEntries(snapshot.categories.map((category) => [category.id, completeness()])),
    categoryTotals: Object.fromEntries(snapshot.categories.map((category) => [category.id, money()])),
    totals: { expenses: money(), income: money(), transfers: money(), deductingTransfers: money(), balance: money() },
    balanceUsedPercent: 0,
  }))
  const yearMap = new Map(years.map((item) => [item.year, item]))
  for (const row of snapshot.report_years) {
    const target = yearMap.get(Number(row.year))
    if (!target) continue
    target.partial![row.currency] = row.partial === true
    target.totals.income[row.currency] = Number(row.income)
    target.totals.expenses[row.currency] = Number(row.expenses)
    target.totals.transfers[row.currency] = Number(row.transfers)
    target.totals.deductingTransfers[row.currency] = Number(row.adjustment)
    target.totals.balance[row.currency] = Number(row.income) - Number(row.expenses) - Number(row.adjustment)
    if (row.currency === "ars" && Number(row.income) > 0) {
      target.balanceUsedPercent = (Number(row.expenses) + Number(row.adjustment) - Number(row.opening_adjustment)) / Number(row.income) * 100
    }
  }
  for (const row of snapshot.report_year_categories) {
    const target = yearMap.get(Number(row.year))?.categoryTotals[row.category_id]
    if (target) target[row.currency] = Number(row.amount)
    const flags = yearMap.get(Number(row.year))?.categoryPartial?.[row.category_id]
    if (flags) flags[row.currency] = row.partial === true
  }
  // The diagnostics RPC is a separate snapshot; never present it as proof of
  // the earlier totals. Keep the very same cookie-derived scope and client.
  let diagnostics: Diagnostics = { status: "unavailable" }
  const previousClosingPartial = referenceParts.month === 1 ? carryInPartial.ars
    : monthlyClosings[`${referenceParts.year}-${String(referenceParts.month - 1).padStart(2, "0")}`]?.partial.ars === true
  if (shouldFetchDiagnostics(includeInvestment && requestedYear === null && requestedMonth === null,
    Object.values(balancePartial), previousClosingPartial)) {
    try {
      const result = await supabase.rpc("partial_balance_diagnostics", { p_year: referenceParts.year, p_month: referenceParts.month, p_mine: scope === "mine" })
      if (!result.error) diagnostics = parseDiagnostics(result.data)
    } catch {
      // A restricted or unavailable diagnostic must not hide the dashboard.
    }
  }
  let periodDiagnostics: PeriodDiagnostics = { status: "unavailable" }
  if (includeInvestment && requestedYear === null && requestedMonth === null && Object.values(periods).some(period => Object.values(period.partial).some(Boolean))) {
    try {
      const result = await supabase.rpc("partial_period_diagnostics", { p_year: referenceParts.year, p_month: referenceParts.month, p_mine: scope === "mine" })
      if (!result.error) periodDiagnostics = parsePeriodDiagnostics(result.data)
    } catch { /* Detail is optional; retain the original partial flags. */ }
  }
  return {
    periodDiagnostics,
    diagnostics,
    referenceDate: snapshot.reference_date,
    periods, balance, balancePartial, carryIn, carryInPartial, monthlyClosings, firstTransactionDate: snapshot.first_transaction_date,
    undatedIncomeExpense: snapshot.undated_income_expense,
    undatedReportActivity: {
      ars: snapshot.undated_income_expense.ars || snapshot.undated_transfer.ars,
      usd_oficial: snapshot.undated_income_expense.usd_oficial || snapshot.undated_transfer.usd_oficial,
      usd_crypto: snapshot.undated_income_expense.usd_crypto || snapshot.undated_transfer.usd_crypto,
    },
    accounts: snapshot.accounts, accountBalances: snapshot.account_balances, accountBalanceKnown: snapshot.account_balance_known,
    categories: snapshot.categories, months, monthlyNets, years,
    investment: includeInvestment && snapshot.investment ? deriveDashboardInvestment(snapshot.investment) : null,
  }
}
