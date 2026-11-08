export type DiagnosticCurrency = "ars" | "usd_oficial" | "usd_crypto"
export type DiagnosticRow = {
  label: string
  balance_date: string
  currency: string
  cause_code: string
  kind: string
  account_id: string | null
  transaction_id: string | null
  description: string | null
  issue_date: string | null
}
export type Diagnostics = { status: "available"; rows: DiagnosticRow[] } | { status: "unavailable" }

export function previousClosingDate(year: number, month: number) {
  const previousYear = month === 1 ? year - 1 : year
  const previousMonth = month === 1 ? 12 : month - 1
  const leap = previousYear % 4 === 0 && (previousYear % 100 !== 0 || previousYear % 400 === 0)
  const days = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][previousMonth - 1]
  return `${String(previousYear).padStart(4, "0")}-${String(previousMonth).padStart(2, "0")}-${days}`
}

export function selectDiagnostics(rows: DiagnosticRow[], label: "current" | "carry" | "previous", currency: DiagnosticCurrency, date: string) {
  return rows.filter((row) => row.label === label && row.currency === currency && row.balance_date === date)
}

export function shouldFetchDiagnostics(dashboard: boolean, partial: boolean[], previousClosingPartial: boolean) {
  return dashboard && (partial.some(Boolean) || previousClosingPartial)
}

export function parseDiagnostics(value: unknown): Diagnostics {
  if (!Array.isArray(value) || value.some((row) => !row || typeof row !== "object" ||
    ![row.label, row.balance_date, row.currency, row.cause_code, row.kind].every((v) => typeof v === "string") ||
    ![row.account_id, row.transaction_id, row.description, row.issue_date].every((v) => v === null || typeof v === "string"))) {
    return { status: "unavailable" }
  }
  return { status: "available", rows: value }
}
