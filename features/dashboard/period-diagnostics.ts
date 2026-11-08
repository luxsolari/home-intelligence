import type { DiagnosticCurrency } from "./partial-diagnostics"

export type PeriodLabel = "current" | "previous" | "scheduled" | "year"
export type PeriodDiagnosticRow = { label: string; start_date: string; end_date: string; currency: string; cause_code: string; account_id: string | null; transaction_id: string | null; description: string | null; issue_date: string | null }
export type PeriodDiagnostics = { status: "available"; rows: PeriodDiagnosticRow[] } | { status: "unavailable" }

export function periodBounds(year: number, month: number, label: PeriodLabel) {
  const date = (y: number, m: number) => `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-01`
  const start = date(year, month)
  const next = month === 12 ? date(year + 1, 1) : date(year, month + 1)
  if (label === "year") return { start: date(year, 1), end: date(year + 1, 1) }
  if (label === "previous") return { start: month === 1 ? date(year - 1, 12) : date(year, month - 1), end: start }
  return { start, end: next }
}
export function selectPeriodDiagnostics(rows: PeriodDiagnosticRow[], label: PeriodLabel, currency: DiagnosticCurrency, year: number, month: number) {
  const { start, end } = periodBounds(year, month, label)
  return rows.filter(row => row.label === label && row.currency === currency && row.start_date === start && row.end_date === end)
}
export function parsePeriodDiagnostics(value: unknown): PeriodDiagnostics {
  if (!Array.isArray(value) || value.some(row => !row || typeof row !== "object" || ![row.label, row.start_date, row.end_date, row.currency, row.cause_code].every(v => typeof v === "string") || ![row.account_id, row.transaction_id, row.description, row.issue_date].every(v => v === null || typeof v === "string"))) return { status: "unavailable" }
  return { status: "available", rows: value }
}
