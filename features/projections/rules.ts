import { aggregateGlobalTotals, buildImpactsBalanceMap } from "@/lib/money-utils"
import type { Account, Transaction } from "@/lib/types"

export type ProjectionModel = "prorated_current" | "actual_to_date" | "last_month"
export type ProjectionSensitivity = "conservative" | "normal" | "aggressive"

export const PROJECTED_PAGE_SIZE = 25

export function calculateMonthOverMonthChange(current: number, previous: number): number | null {
  if (previous === 0) {
    if (current === 0) return 0
    return null
  }

  return ((current - previous) / Math.abs(previous)) * 100
}

export function calculateSavingsRate(income: number, expenses: number): number {
  if (income <= 0) return 0
  return ((income - expenses) / income) * 100
}

export function calculateExpenseRate(income: number, expenses: number): number {
  if (income <= 0) return 0
  return (expenses / income) * 100
}

export function getCurrentWeight(
  elapsedDays: number,
  daysInMonth: number,
  sensitivity: ProjectionSensitivity,
): number {
  const monthProgress = Math.min(Math.max(elapsedDays / daysInMonth, 0), 1)
  const exponentBySensitivity: Record<ProjectionSensitivity, number> = {
    conservative: 1.4,
    normal: 1,
    aggressive: 0.7,
  }

  return monthProgress ** exponentBySensitivity[sensitivity]
}

export function resolveIncomeProjectedValue(
  model: ProjectionModel,
  currentIncome: number,
  lastMonthIncome: number,
  elapsedDays: number,
  daysInMonth: number,
  sensitivity: ProjectionSensitivity,
): number {
  if (model === "actual_to_date") return currentIncome
  if (model === "last_month") return lastMonthIncome

  const proratedCurrent = (currentIncome / elapsedDays) * daysInMonth
  if (lastMonthIncome <= 0) return proratedCurrent

  const currentWeight = getCurrentWeight(elapsedDays, daysInMonth, sensitivity)
  return lastMonthIncome * (1 - currentWeight) + proratedCurrent * currentWeight
}

export function resolveExpenseProjectedValue(
  model: ProjectionModel,
  currentExpenses: number,
  lastMonthExpenses: number,
  elapsedDays: number,
  daysInMonth: number,
  sensitivity: ProjectionSensitivity,
): number {
  if (model === "actual_to_date") return currentExpenses
  if (model === "last_month") return lastMonthExpenses

  const proratedCurrent = (currentExpenses / elapsedDays) * daysInMonth
  if (lastMonthExpenses <= 0) return proratedCurrent

  const currentWeight = getCurrentWeight(elapsedDays, daysInMonth, sensitivity)
  return lastMonthExpenses * (1 - currentWeight) + proratedCurrent * currentWeight
}

export function resolveProjectionModel(setting: string | null, fallback: ProjectionModel): ProjectionModel {
  if (setting === "actual_to_date" || setting === "last_month" || setting === "prorated_current") {
    return setting
  }

  return fallback
}

export function resolveProjectionSensitivity(
  setting: string | null,
  fallback: ProjectionSensitivity,
): ProjectionSensitivity {
  if (setting === "conservative" || setting === "normal" || setting === "aggressive") {
    return setting
  }

  return fallback
}

export const PROJECTION_DEGENERATE_RATE_THRESHOLD = 300

export function isProjectionDegenerate(income: number, rate: number): boolean {
  return income <= 0 || Math.abs(rate) > PROJECTION_DEGENERATE_RATE_THRESHOLD
}

export function resolveExpenseProjectedValueWithFloor(
  model: ProjectionModel,
  statisticalExpenses: number,
  currentExpenses: number,
  scheduledExpensesRemaining: number,
  includeScheduledExpenses: boolean,
): number {
  if (model === "actual_to_date" || !includeScheduledExpenses) return statisticalExpenses

  const knownExpenses = currentExpenses + scheduledExpensesRemaining
  return Math.max(statisticalExpenses, knownExpenses)
}

export interface ProjectedKpis {
  totalExpenses: number
  totalIncome: number
  balance: number
  unconfirmedCount: number
}

export function computeProjectedKpis(
  transactions: Transaction[],
  accounts: Account[] = [],
): ProjectedKpis {
  const impactsBalanceByAccount = buildImpactsBalanceMap(accounts)
  const totals = aggregateGlobalTotals(
    transactions.map((transaction) => ({
      ...transaction,
      account_id: transaction.account_id ?? null,
      destination_account_id: transaction.destination_account_id ?? null,
    })),
    impactsBalanceByAccount,
  )

  return {
    totalExpenses: totals.expense.ars,
    totalIncome: totals.income.ars,
    balance: totals.balance.ars,
    unconfirmedCount: transactions.length,
  }
}

// Use amounts when a ratio cannot express a meaningful 100% split.
export type ProjectionSplitMode = "ratio" | "amounts"

export interface ProjectionSplitInput {
  isDegenerate: boolean
  savingsRate: number
  expenseRate: number
  savingsAmount: number
  expenseAmount: number
}

export interface ProjectionSplit {
  mode: ProjectionSplitMode
  // Display actual percentages, including negatives and values above 100.
  savingsPercent: number
  expensePercent: number
  // Bar widths are clamped and sum to 100 in ratio mode.
  savingsBarWidth: number
  expenseBarWidth: number
  savingsAmount: number
  expenseAmount: number
}

export interface ProjectionChip {
  key: string
  label: string
}

const projectionModelChipLabel: Record<ProjectionModel, string> = {
  prorated_current: "EXTRAPOLACIÓN",
  actual_to_date: "SIN PROYECCIÓN",
  last_month: "MES ANTERIOR",
}

function clampPercent(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.min(Math.max(value, 0), 100)
}

export function resolveProjectionSplit(input: ProjectionSplitInput): ProjectionSplit {
  const base = {
    savingsPercent: input.savingsRate,
    expensePercent: input.expenseRate,
    savingsAmount: input.savingsAmount,
    expenseAmount: input.expenseAmount,
  }

  // Without meaningful projected income, there is no 100% to divide.
  if (input.isDegenerate) {
    return { ...base, mode: "amounts", savingsBarWidth: 0, expenseBarWidth: 0 }
  }

  // Derive expense width as the remainder so the bar sums to 100.
  const savingsBarWidth = clampPercent(input.savingsRate)

  return {
    ...base,
    mode: "ratio",
    savingsBarWidth,
    expenseBarWidth: 100 - savingsBarWidth,
  }
}

export function buildProjectionConfigChips(
  model: ProjectionModel,
  includesTransfers: boolean,
  includesScheduledExpenses: boolean,
): ProjectionChip[] {
  const chips: ProjectionChip[] = [
    { key: "model", label: projectionModelChipLabel[model] },
    { key: "transfers", label: includesTransfers ? "+TRANSF" : "SIN TRANSF" },
  ]

  // Actual-to-date mode has no future scheduled expenses.
  if (model !== "actual_to_date") {
    chips.push({ key: "scheduled", label: includesScheduledExpenses ? "+PROGRAM" : "SIN PROGRAM" })
  }

  return chips
}
