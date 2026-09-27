const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/
const DATE_ONLY_PREFIX_REGEX = /^(\d{4}-\d{2}-\d{2})T/
const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/

// Server callers cannot import constants from a "use client" module.
export const DEFAULT_TIMEZONE = "America/Argentina/Buenos_Aires"
export const DEFAULT_TIME_FORMAT = "24h"

const AR_SHORT_MONTHS = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"]

export type DateOnlyParts = {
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

/** For local DateOnly round trips only; use getDateOnlyInTZ for "now" on servers. */
export function toDateOnlyStringFromDate(date: Date): string {
  // date-contract-allow: local round trip, never applied to "now".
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

/** Convert entered local date/time in an IANA zone to UTC; refine once for DST. */
export function naiveLocalTimeToUTCISO(dateOnly: string, timeHHmm: string, ianaTimezone: string): string | null {
  const parsedDate = parseDateOnly(dateOnly)
  const normalizedTime = normalizeTimeHHmm(timeHHmm)
  if (!parsedDate || !normalizedTime) return null

  const [hours, minutes] = normalizedTime.split(":").map(Number)
  const pad = (n: number) => String(n).padStart(2, "0")
  const naiveISO = `${parsedDate.year}-${pad(parsedDate.month)}-${pad(parsedDate.day)}T${pad(hours)}:${pad(minutes)}:00`

  const naiveAsUTC = new Date(`${naiveISO}Z`)
  if (Number.isNaN(naiveAsUTC.getTime())) return null

  const getOffsetMs = (refUTC: Date): number => {
    const fmt = new Intl.DateTimeFormat("en-CA", {
      timeZone: ianaTimezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: false,
    })
    const parts = fmt.formatToParts(refUTC)
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "0"
    const localISO = `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}Z`
    const formattedAsUTC = new Date(localISO)
    return Number.isNaN(formattedAsUTC.getTime()) ? 0 : refUTC.getTime() - formattedAsUTC.getTime()
  }

  const approx = new Date(naiveAsUTC.getTime() + getOffsetMs(naiveAsUTC))
  // Recheck the offset at the candidate instant for DST boundaries.
  const result = new Date(naiveAsUTC.getTime() + getOffsetMs(approx))
  return result.toISOString()
}

/** Format an instant in the selected IANA zone for Spanish-AR display. */
export function formatDateTimeInTZ(
  input: Date | string | number,
  ianaTimezone: string,
  options: { includeYear?: boolean; timeFormat?: string } = {},
): string {
  const { includeYear = true, timeFormat = "24h" } = options

  // DateOnly has no time or timezone to convert.
  if (typeof input === "string" && isDateOnlyString(input)) {
    return formatDateOnlyCompactAR(input, { includeYear })
  }

  const date = toSafeDate(input)
  if (Number.isNaN(date.getTime())) return "-"

  const use12h = timeFormat === "12h"

  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: ianaTimezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: use12h,
  })

  const parts = fmt.formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ""
  const day = get("day")
  const monthNum = Number(get("month"))
  const monthStr = AR_SHORT_MONTHS[monthNum - 1] ?? ""
  const year = get("year")
  let hour = get("hour")
  const minute = get("minute")
  const dayPeriod = get("dayPeriod")

  if (!use12h && hour === "24") hour = "00"

  const base = includeYear ? `${day} ${monthStr} ${year}` : `${day} ${monthStr}`
  
  if (use12h && dayPeriod) {
    return `${base} ${hour}:${minute} ${dayPeriod.toLowerCase()}`
  }
  
  return `${base} ${hour}:${minute}`
}

export function getDateOnlyInTZ(date: Date, ianaTimezone: string): string {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: ianaTimezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  })
  const parts = fmt.formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ""
  return `${get("year")}-${get("month")}-${get("day")}`
}

/** Intl rejects unknown IANA zones with RangeError. */
export function isValidTimeZone(value: string): boolean {
  if (!value.trim()) return false
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value })
    return true
  } catch {
    return false
  }
}

/** Calendar parts in an explicit zone; month is 1-indexed.
 * Server callers must not derive today from the runtime zone. */
export function getDatePartsInTZ(date: Date, ianaTimezone: string): DateOnlyParts {
  const dateOnly = getDateOnlyInTZ(date, ianaTimezone)
  const parts = parseDateOnly(dateOnly)
  // A bad zone must fail rather than silently return a wrong date.
  if (!parts) throw new Error(`getDatePartsInTZ: could not parse ${dateOnly} for timezone ${ianaTimezone}`)
  return parts
}

export function getTimeHHmmInTZ(date: Date, ianaTimezone: string): string {
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: ianaTimezone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
  const parts = fmt.formatToParts(date)
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? ""
  let hour = get("hour")
  if (hour === "24") hour = "00"
  
  return `${hour.padStart(2, "0")}:${get("minute").padStart(2, "0")}`
}

export function combineDateOnlyAndTimeToISOString(dateOnly: string, timeHHmm: string, ianaTimezone?: string): string | null {
  if (ianaTimezone) {
    return naiveLocalTimeToUTCISO(dateOnly, timeHHmm, ianaTimezone)
  }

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

export function formatDateOnlyCompactAR(value: string, options: { includeYear?: boolean } = {}): string {
  const { includeYear = true } = options
  const parsed = parseDateOnly(value)
  if (!parsed) return "-"

  const day = String(parsed.day).padStart(2, "0")
  const month = AR_SHORT_MONTHS[parsed.month - 1] || ""
  if (!includeYear) return `${day} ${month}`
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


/** Count calendar days in the household zone on servers, viewer zone in clients.
 * Compare UTC midnights so DST cannot make a day 23 or 25 hours long. */
export function daysUntilDateOnly(
  targetDateOnly: string,
  now = new Date(),
  ianaTimezone?: string,
): number | null {
  const target = parseDateOnly(targetDateOnly)
  if (!target) return null

  const today = ianaTimezone
    ? getDatePartsInTZ(now, ianaTimezone)
    // No zone means the viewer's local day; server callers must pass one.
    : { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }

  const msPerDay = 24 * 60 * 60 * 1000
  const targetUTC = Date.UTC(target.year, target.month - 1, target.day)
  const todayUTC = Date.UTC(today.year, today.month - 1, today.day)
  return Math.round((targetUTC - todayUTC) / msPerDay)
}
