import { getDateOnlyInTZ, parseDateOnly } from "@/lib/date-utils"

export type StatementPreset = "last-month" | "last-quarter" | "last-year"
export type StatementPeriod = { from: string; to: string }

function date(year: number, month: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`
}

export function previousStatementDate(value: string): string {
  const parts = parseDateOnly(value)
  if (!parts) throw new Error("Invalid statement date")
  const previous = new Date(Date.UTC(parts.year, parts.month - 1, parts.day - 1))
  return date(previous.getUTCFullYear(), previous.getUTCMonth() + 1, previous.getUTCDate())
}

export function resolveStatementPeriod(
  input: { preset?: string | null; from?: string | null; to?: string | null },
  now: Date,
  timezone: string,
): StatementPeriod | null {
  if (input.preset) {
    if (input.from || input.to) return null
    const today = parseDateOnly(getDateOnlyInTZ(now, timezone))!
    if (input.preset === "last-year") return { from: date(today.year - 1, 1, 1), to: date(today.year - 1, 12, 31) }
    if (input.preset === "last-month") {
      const end = new Date(Date.UTC(today.year, today.month - 1, 0))
      return { from: date(end.getUTCFullYear(), end.getUTCMonth() + 1, 1), to: date(end.getUTCFullYear(), end.getUTCMonth() + 1, end.getUTCDate()) }
    }
    if (input.preset === "last-quarter") {
      const quarterStartMonth = Math.floor((today.month - 1) / 3) * 3 + 1
      const end = new Date(Date.UTC(today.year, quarterStartMonth - 1, 0))
      const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - 2, 1))
      return { from: date(start.getUTCFullYear(), start.getUTCMonth() + 1, 1), to: date(end.getUTCFullYear(), end.getUTCMonth() + 1, end.getUTCDate()) }
    }
    return null
  }
  const from = input.from ?? ""
  const to = input.to ?? ""
  if (!parseDateOnly(from) || !parseDateOnly(to) || from > to) return null
  return { from, to }
}
