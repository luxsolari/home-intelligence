const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/
const DATE_ONLY_PREFIX_REGEX = /^(\d{4}-\d{2}-\d{2})T/
const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/

const AR_SHORT_MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

type DateOnlyParts = {
  year: number
  month: number
  day: number
}

function toSafeDate(input: Date | string | number): Date {
  if (input instanceof Date) return input
  return new Date(input)
}

export function isDateOnlyString(value: string): boolean {
  return DATE_ONLY_REGEX.test(value.trim())
}

export function parseDateOnly(value: string): DateOnlyParts | null {
  const match = value.trim().match(DATE_ONLY_REGEX)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  if (!Number.isFinite(year) || !Number.isFinite(month) || !Number.isFinite(day)) return null

  const candidate = new Date(year, month - 1, day)
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() + 1 !== month ||
    candidate.getDate() !== day
  ) {
    return null
  }

  return { year, month, day }
}

export function toDateOnlyStringFromDate(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

export function toTimeHHmmFromDate(date: Date): string {
  return `${String(date.getHours()).padStart(2, "0")}:${String(date.getMinutes()).padStart(2, "0")}`
}

export function normalizeTimeHHmm(value: string | null | undefined): string {
  if (!value) return ""
  const trimmed = value.trim()
  const match = trimmed.match(HH_MM_REGEX)
  if (!match) return ""
  return `${match[1]}:${match[2]}`
}

export function normalizeDateOnly(value: string | null | undefined): string {
  if (!value) return ""

  const trimmed = value.trim()
  if (!trimmed) return ""

  const direct = parseDateOnly(trimmed)
  if (direct) {
    return `${direct.year}-${String(direct.month).padStart(2, "0")}-${String(direct.day).padStart(2, "0")}`
  }

  const prefixMatch = trimmed.match(DATE_ONLY_PREFIX_REGEX)
  if (prefixMatch && parseDateOnly(prefixMatch[1])) {
    return prefixMatch[1]
  }

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return ""
  return toDateOnlyStringFromDate(parsed)
}

export function parseDateOnlyToLocalDate(value: string): Date | null {
  const parsed = parseDateOnly(value)
  if (!parsed) return null
  return new Date(parsed.year, parsed.month - 1, parsed.day)
}

export function getLocalTimeFromDateTime(value: string | null | undefined): string {
  if (!value) return ""
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) return ""
  return toTimeHHmmFromDate(parsed)
}

export function combineDateOnlyAndTimeToISOString(dateOnly: string, timeHHmm: string): string | null {
  const parsedDate = parseDateOnly(dateOnly)
  const normalizedTime = normalizeTimeHHmm(timeHHmm)
  if (!parsedDate || !normalizedTime) return null

  const [hours, minutes] = normalizedTime.split(":").map((value) => Number(value))
  const localDateTime = new Date(parsedDate.year, parsedDate.month - 1, parsedDate.day, hours, minutes, 0, 0)

  if (Number.isNaN(localDateTime.getTime())) return null
  return localDateTime.toISOString()
}

export function parseFlexibleDateTime(value: string | null | undefined): Date | null {
  if (!value) return null

  const trimmed = value.trim()
  if (!trimmed) return null

  const dateOnly = parseDateOnly(trimmed)
  if (dateOnly) {
    // Use local noon for date-only fallbacks to avoid accidental day shifts.
    return new Date(dateOnly.year, dateOnly.month - 1, dateOnly.day, 12, 0, 0, 0)
  }

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return parsed
}

export function addDaysToDateTime(value: string | null | undefined, days: number): Date | null {
  const parsed = parseFlexibleDateTime(value)
  if (!parsed) return null

  const result = new Date(parsed)
  result.setDate(result.getDate() + days)
  return result
}

export function daysUntilDateTime(value: string | null | undefined, now = new Date()): number | null {
  const target = parseFlexibleDateTime(value)
  if (!target) return null

  return Math.ceil((target.getTime() - now.getTime()) / (24 * 60 * 60 * 1000))
}

export function formatDateOnlyCompactAR(value: string): string {
  const parsed = parseDateOnly(value)
  if (!parsed) return "-"

  const day = String(parsed.day).padStart(2, "0")
  const month = AR_SHORT_MONTHS[parsed.month - 1] || ""
  return `${day} ${month} ${parsed.year}`
}

export function formatDateTimeCompactAR(input: Date | string | number, includeYear = true): string {
  const date = toSafeDate(input)
  if (Number.isNaN(date.getTime())) return "-"

  const day = String(date.getDate()).padStart(2, "0")
  const month = AR_SHORT_MONTHS[date.getMonth()] || ""
  const year = date.getFullYear()
  const hours = String(date.getHours()).padStart(2, "0")
  const minutes = String(date.getMinutes()).padStart(2, "0")

  if (!includeYear) return `${day} ${month} ${hours}:${minutes}`
  return `${day} ${month} ${year} ${hours}:${minutes}`
}

export function addDaysToDateOnly(value: string, days: number): string | null {
  const date = parseDateOnlyToLocalDate(value)
  if (!date) return null
  date.setDate(date.getDate() + days)
  return toDateOnlyStringFromDate(date)
}

export function startOfTodayLocal(now = new Date()): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate())
}

export function daysUntilDateOnly(targetDateOnly: string, now = new Date()): number | null {
  const target = parseDateOnlyToLocalDate(targetDateOnly)
  if (!target) return null

  const today = startOfTodayLocal(now)
  const msPerDay = 24 * 60 * 60 * 1000
  return Math.ceil((target.getTime() - today.getTime()) / msPerDay)
}
