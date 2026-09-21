const DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/
const DATE_ONLY_PREFIX_REGEX = /^(\d{4}-\d{2}-\d{2})T/
const HH_MM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/

// Live here (not the "use client" provider modules) because Next.js
// replaces every export of a "use client" file with a throwing stub when
// imported into server code, so plain string constants needed by server
// actions/components can't live there.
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

/**
 * Formats a Date's *runtime-local* calendar components as YYYY-MM-DD.
 *
 * Only valid as the inverse of parseDateOnlyToLocalDate — a round trip through
 * local-midnight, which is internally consistent and DST-safe (verified across
 * half-hour-offset zones). NEVER call it on `new Date()` or anything derived
 * from "now": on a UTC server that yields the UTC date, not the household's.
 * Use getDateOnlyInTZ(date, timezone) for that. See TD-002.
 */
export function toDateOnlyStringFromDate(date: Date): string {
  // The inverse of parseDateOnlyToLocalDate: both ends use the same
  // runtime-local frame, so the round trip never crosses a zone. Its only
  // production caller is addDaysToDateOnly, covered by tests across
  // half-hour-offset DST zones.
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

/**
 * Convert a naive local time (user-entered date + time in a specific IANA timezone)
 * to a correct UTC ISO string.
 *
 * Example: date="2026-03-06", time="11:30", tz="America/Argentina/Buenos_Aires"
 * → "2026-03-06T14:30:00.000Z"  (ART is UTC-3, so 11:30 ART = 14:30 UTC)
 *
 * Uses Intl.DateTimeFormat offset inference — no external dependencies.
 * Does one refinement pass to handle DST boundary edge cases.
 */
export function naiveLocalTimeToUTCISO(dateOnly: string, timeHHmm: string, ianaTimezone: string): string | null {
  const parsedDate = parseDateOnly(dateOnly)
  const normalizedTime = normalizeTimeHHmm(timeHHmm)
  if (!parsedDate || !normalizedTime) return null

  const [hours, minutes] = normalizedTime.split(":").map(Number)
  const pad = (n: number) => String(n).padStart(2, "0")
  const naiveISO = `${parsedDate.year}-${pad(parsedDate.month)}-${pad(parsedDate.day)}T${pad(hours)}:${pad(minutes)}:00`

  // Treat the naive local time as UTC temporarily so we can measure what the
  // target timezone would actually display at that same clock reading.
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
    // Reconstruct an ISO string from the TZ-local parts and parse as UTC
    const localISO = `${get("year")}-${get("month")}-${get("day")}T${get("hour")}:${get("minute")}:${get("second")}Z`
    const formattedAsUTC = new Date(localISO)
    return Number.isNaN(formattedAsUTC.getTime()) ? 0 : refUTC.getTime() - formattedAsUTC.getTime()
  }

  // First pass: approximate correct UTC
  const approx = new Date(naiveAsUTC.getTime() + getOffsetMs(naiveAsUTC))
  // Refinement pass: handles DST transitions where offset changes at the boundary
  const result = new Date(naiveAsUTC.getTime() + getOffsetMs(approx))
  return result.toISOString()
}

/**
 * Format a datetime value in a specific IANA timezone using compact Spanish-AR notation.
 * Always timezone-deterministic (works identically on server and client).
 *
 * Examples (timezone = "America/Argentina/Buenos_Aires"):
 *   "2026-03-06T14:30:00Z" → "06 mar 2026 11:30"
 *   "2026-03-06T14:30:00Z" (includeYear=false) → "06 mar 11:30"
 */
export function formatDateTimeInTZ(
  input: Date | string | number,
  ianaTimezone: string,
  options: { includeYear?: boolean; timeFormat?: string } = {},
): string {
  const { includeYear = true, timeFormat = "24h" } = options

  // Un valor date-only no denota un instante, así que no tiene hora que mostrar
  // en ninguna zona. `new Date("YYYY-MM-DD")` lo leería como medianoche UTC y
  // lo correría al día anterior en Buenos Aires, inventando además una hora.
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

  // Cleanup 24h bugs in some Intl implementations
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

/**
 * Whether a string is a timezone Intl will accept.
 *
 * Intl throws RangeError on an unknown zone rather than returning a flag, so
 * probing is the only check available. Used at three boundaries: the first-run
 * schema, the generic settings writes, and getHouseholdTimezone's read. See
 * TD-004.
 */
export function isValidTimeZone(value: string): boolean {
  if (!value.trim()) return false
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value })
    return true
  } catch {
    return false
  }
}

/**
 * The calendar year, month and day of an instant in a given zone.
 *
 * `month` is 1-indexed, matching parseDateOnly and SQL, NOT Date#getMonth().
 *
 * Use this wherever server-side code needs "the current year" or "the current
 * month": reading them off a bare Date gives whatever zone the process runs in,
 * which is UTC on Vercel. See TD-003.
 */
export function getDatePartsInTZ(date: Date, ianaTimezone: string): DateOnlyParts {
  const dateOnly = getDateOnlyInTZ(date, ianaTimezone)
  const parts = parseDateOnly(dateOnly)
  // Unreachable for a valid zone: Intl throws on a bad one, and a good one
  // always yields a well-formed YYYY-MM-DD. Throwing rather than falling back
  // is deliberate — a silent wrong date is the bug this helper exists to stop.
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


/**
 * Whole calendar days from today until a date-only value.
 *
 * `ianaTimezone` decides which day counts as "today". Server callers must pass
 * the household zone (TD-003); client callers can omit it, because there the
 * runtime zone is the viewer's own.
 *
 * The difference is taken between two UTC midnights, so it is always an exact
 * multiple of a day. The previous implementation subtracted two *local*
 * midnights, which are 23 or 25 hours apart across a DST transition and could
 * therefore land a day out in a DST-observing zone.
 */
export function daysUntilDateOnly(
  targetDateOnly: string,
  now = new Date(),
  ianaTimezone?: string,
): number | null {
  const target = parseDateOnly(targetDateOnly)
  if (!target) return null

  const today = ianaTimezone
    ? getDatePartsInTZ(now, ianaTimezone)
    // No zone given: the runtime's calendar day, which is the right default in
    // a client component and wrong on a server. Hence the parameter.
    : { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }

  const msPerDay = 24 * 60 * 60 * 1000
  const targetUTC = Date.UTC(target.year, target.month - 1, target.day)
  const todayUTC = Date.UTC(today.year, today.month - 1, today.day)
  return Math.round((targetUTC - todayUTC) / msPerDay)
}
