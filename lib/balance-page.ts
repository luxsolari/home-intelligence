import { getDataScope } from "@/features/settings/actions"
import type { AnnualBalance, MonthlyBalance } from "@/features/balances/types"
import type { GlobalTotals } from "@/lib/money-utils"
import { createClient } from "@/lib/supabase/server"
import type { Account, Category } from "@/lib/types"
import { deriveDashboardInvestment, type DashboardInvestmentInput } from "@/features/investments/dashboard-snapshot"

type Currency = "ars" | "usd_oficial" | "usd_crypto"
type Money = Record<Currency, number>
type Period = "current" | "previous" | "scheduled" | "year"
type PeriodRow = {
  name: Period; currency: Currency; income: number; expense: number; transfer: number; balance: number
  non_savings_income: number; non_savings_expense: number; non_savings_balance: number
}
type MonthRow = { month: string; currency: Currency; income: number; expenses: number; transfers: number; adjustment: number }
type CategoryRow = { month: string; category_id: string; currency: Currency; amount: number }
type AccountMonth = { id: string; month: string; amount: number }
type YearRow = { year: number; currency: Currency; income: number; expenses: number; transfers: number; adjustment: number; opening_adjustment: number }
type YearCategoryRow = { year: number; category_id: string; currency: Currency; amount: number }
type Snapshot = {
  periods: PeriodRow[]
  cumulative: Array<{ currency: Currency; balance: number; carry_in: number }>
  first_transaction_date: string | null
  accounts: Account[]
  account_balances: Record<string, number>
  account_months: AccountMonth[]
  categories: Category[]
  report_months: MonthRow[]
  report_categories: CategoryRow[]
  report_years: YearRow[]
  report_year_categories: YearCategoryRow[]
  investment: DashboardInvestmentInput | null
}

const money = (): Money => ({ ars: 0, usd_oficial: 0, usd_crypto: 0 })
const totals = (): GlobalTotals => ({
  income: money(), expense: money(), transfer: money(), transfer_deducting: money(),
  transfer_deducting_non_savings: money(), balance: money(),
})

export async function getBalancePageSnapshot(year: number, month: number, includeInvestment = false) {
  if (!Number.isInteger(year) || year < 1 || year > 9998 || !Number.isInteger(month) || month < 1 || month > 12) {
    throw new Error("La fecha no es válida")
  }
  const scope = await getDataScope()
  const supabase = await createClient()
  if (scope === "mine") {
    const { data: auth, error: authError } = await supabase.auth.getUser()
    if (authError || !auth.user) throw new Error("No se pudo identificar tu sesión")
  }
  const { data, error } = await supabase.rpc("balance_page_snapshot", { p_year: year, p_month: month, p_mine: scope === "mine", p_include_investments: includeInvestment })
  if (error) throw error
  if (!data || !Array.isArray(data.periods) || !Array.isArray(data.cumulative) || !Array.isArray(data.accounts)
    || !data.account_balances || !Array.isArray(data.account_months) || !Array.isArray(data.categories)
    || !Array.isArray(data.report_months) || !Array.isArray(data.report_categories)
    || !Array.isArray(data.report_years) || !Array.isArray(data.report_year_categories)) {
    throw new Error("No se pudieron calcular los saldos")
  }
  const snapshot = data as Snapshot
  if (includeInvestment && (!snapshot.investment || !Array.isArray(snapshot.investment.assets)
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
  if (snapshot.periods.length !== 12 || periodPairs.size !== 12 || snapshot.cumulative.length !== 3 || cumulativeCurrencies.size !== 3
    || snapshot.periods.some((row) => !periodKeys.has(row.name) || !currencyKeys.has(row.currency)
      || [row.income, row.expense, row.transfer, row.balance, row.non_savings_income, row.non_savings_expense, row.non_savings_balance].some((value) => !isNumber(value)))
    || snapshot.cumulative.some((row) => !currencyKeys.has(row.currency) || !isNumber(row.balance) || !isNumber(row.carry_in))
    || snapshot.accounts.some((account) => !Object.hasOwn(snapshot.account_balances, account.id) || !isNumber(snapshot.account_balances[account.id]))) {
    throw new Error("No se pudieron calcular los saldos")
  }
  const periods: Record<Period, GlobalTotals> = { current: totals(), previous: totals(), scheduled: totals(), year: totals() }
  for (const row of snapshot.periods) {
    const target = periods[row.name]
    target.income[row.currency] = Number(row.income)
    target.expense[row.currency] = Number(row.expense)
    target.transfer[row.currency] = Number(row.transfer)
    target.balance[row.currency] = Number(row.balance)
    target.transfer_deducting[row.currency] = Number(row.income) - Number(row.expense) - Number(row.balance)
    target.transfer_deducting_non_savings[row.currency] = Number(row.non_savings_income) - Number(row.non_savings_expense) - Number(row.non_savings_balance)
  }
  const balance = money()
  const carryIn = money()
  for (const row of snapshot.cumulative) {
    balance[row.currency] = Number(row.balance)
    carryIn[row.currency] = Number(row.carry_in)
  }
  const months: MonthlyBalance[] = Array.from({ length: 12 }, (_, index) => ({
    month: `${year}-${String(index + 1).padStart(2, "0")}`,
    categoryTotals: Object.fromEntries(snapshot.categories.map((category) => [category.id, money()])),
    totals: { expenses: money(), income: money(), transfers: money(), deductingTransfers: money() },
  }))
  const monthMap = new Map(months.map((item) => [item.month, item]))
  for (const row of snapshot.report_months) {
    const target = monthMap.get(row.month)
    if (!target) continue
    target.totals.income[row.currency] = Number(row.income)
    target.totals.expenses[row.currency] = Number(row.expenses)
    target.totals.transfers[row.currency] = Number(row.transfers)
    target.totals.deductingTransfers[row.currency] = Number(row.adjustment)
  }
  for (const row of snapshot.report_categories) {
    const target = monthMap.get(row.month)?.categoryTotals[row.category_id]
    if (target) target[row.currency] = Number(row.amount)
  }
  const monthlyNets: Record<string, Record<string, number>> = {}
  for (const row of snapshot.account_months) {
    monthlyNets[row.id] ??= {}
    monthlyNets[row.id][row.month] = Number(row.amount)
  }
  const years: AnnualBalance[] = [year - 2, year - 1, year].map((value) => ({
    year: value,
    categoryTotals: Object.fromEntries(snapshot.categories.map((category) => [category.id, money()])),
    totals: { expenses: money(), income: money(), transfers: money(), deductingTransfers: money(), balance: money() },
    balanceUsedPercent: 0,
  }))
  const yearMap = new Map(years.map((item) => [item.year, item]))
  for (const row of snapshot.report_years) {
    const target = yearMap.get(Number(row.year))
    if (!target) continue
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
  }
  return {
    periods, balance, carryIn, firstTransactionDate: snapshot.first_transaction_date,
    accounts: snapshot.accounts, accountBalances: snapshot.account_balances,
    categories: snapshot.categories, months, monthlyNets, years,
    investment: includeInvestment && snapshot.investment ? deriveDashboardInvestment(snapshot.investment) : null,
  }
}
