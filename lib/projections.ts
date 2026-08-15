export type ProjectionModel = "prorated_current" | "actual_to_date" | "last_month"
export type ProjectionSensitivity = "conservative" | "normal" | "aggressive"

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
