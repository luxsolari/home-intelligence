import { describe, expect, it } from "vitest"
import {
  addDaysToDateOnly,
  combineDateOnlyAndTimeToISOString,
  daysUntilDateOnly,
  formatDateOnlyCompactAR,
  formatDateTimeInTZ,
  getDateOnlyInTZ,
  getLocalTimeFromDateTime,
  isDateOnlyString,
  naiveLocalTimeToUTCISO,
  normalizeDateOnly,
  normalizeTimeHHmm,
  parseDateOnly,
  parseDateOnlyToLocalDate,
  toDateOnlyStringFromDate,
  toTimeHHmmFromDate,
} from "./date-utils"

describe("date-utils", () => {
  it("detects valid date-only strings", () => {
    expect(isDateOnlyString("2026-03-06")).toBe(true)
    expect(isDateOnlyString("2026-3-6")).toBe(false)
    expect(isDateOnlyString("2026-03-06T10:00:00Z")).toBe(false)
  })

  it("parses valid date-only values and rejects invalid dates", () => {
    expect(parseDateOnly("2026-03-06")).toEqual({ year: 2026, month: 3, day: 6 })
    expect(parseDateOnly("2026-02-30")).toBeNull()
    expect(parseDateOnly("not-a-date")).toBeNull()
  })

  it("normalizes date-only and timestamp-like strings", () => {
    expect(normalizeDateOnly("2026-03-06")).toBe("2026-03-06")
    expect(normalizeDateOnly("2026-03-06T18:25:11.000Z")).toBe("2026-03-06")
    expect(normalizeDateOnly("")).toBe("")
  })

  it("formats date-only values in compact AR style", () => {
    expect(formatDateOnlyCompactAR("2026-03-06")).toBe("06 mar 2026")
    expect(formatDateOnlyCompactAR("invalid")).toBe("-")
  })

  it("computes day differences from local calendar days", () => {
    const now = new Date(2026, 2, 6, 12, 0, 0, 0)
    expect(daysUntilDateOnly("2026-03-06", now)).toBe(0)
    expect(daysUntilDateOnly("2026-03-07", now)).toBe(1)
    expect(daysUntilDateOnly("2026-03-05", now)).toBe(-1)
  })

  it("adds days preserving date-only semantics", () => {
    expect(addDaysToDateOnly("2026-03-06", 10)).toBe("2026-03-16")
    expect(addDaysToDateOnly("2026-03-06", -6)).toBe("2026-02-28")
  })

  it("roundtrips date-only from Date objects", () => {
    const localDate = parseDateOnlyToLocalDate("2026-03-06")
    expect(localDate).not.toBeNull()
    expect(toDateOnlyStringFromDate(localDate!)).toBe("2026-03-06")
  })

  it("normalizes and formats HH:mm time strings", () => {
    const localDate = new Date(2026, 2, 6, 9, 5)
    expect(toTimeHHmmFromDate(localDate)).toBe("09:05")
    expect(normalizeTimeHHmm("19:45")).toBe("19:45")
    expect(normalizeTimeHHmm("25:99")).toBe("")
  })

  it("extracts local HH:mm from datetime values", () => {
    const dt = new Date(2026, 2, 6, 14, 30).toISOString()
    expect(getLocalTimeFromDateTime(dt)).toBe("14:30")
  })

  it("combines date-only and time to ISO safely", () => {
    const combined = combineDateOnlyAndTimeToISOString("2026-03-06", "14:45")
    expect(combined).not.toBeNull()

    const parsed = new Date(combined!)
    expect(toDateOnlyStringFromDate(parsed)).toBe("2026-03-06")
    expect(toTimeHHmmFromDate(parsed)).toBe("14:45")
  })

  it("naiveLocalTimeToUTCISO converts ART naive time to correct UTC", () => {
    // Buenos Aires is UTC-3. 11:30 ART should be stored as 14:30 UTC.
    const result = naiveLocalTimeToUTCISO("2026-03-06", "11:30", "America/Argentina/Buenos_Aires")
    expect(result).not.toBeNull()
    const parsed = new Date(result!)
    expect(parsed.toISOString()).toBe("2026-03-06T14:30:00.000Z")
  })

  it("naiveLocalTimeToUTCISO converts UTC naive time to correct UTC (no offset)", () => {
    // UTC timezone: 10:00 UTC should be stored as 10:00 UTC.
    const result = naiveLocalTimeToUTCISO("2026-03-06", "10:00", "UTC")
    expect(result).not.toBeNull()
    const parsed = new Date(result!)
    expect(parsed.toISOString()).toBe("2026-03-06T10:00:00.000Z")
  })

  it("naiveLocalTimeToUTCISO returns null for invalid inputs", () => {
    expect(naiveLocalTimeToUTCISO("not-a-date", "10:00", "America/Argentina/Buenos_Aires")).toBeNull()
    expect(naiveLocalTimeToUTCISO("2026-03-06", "99:99", "America/Argentina/Buenos_Aires")).toBeNull()
  })

  it("combineDateOnlyAndTimeToISOString uses TZ offset when timezone provided", () => {
    // Same assertion as naiveLocalTimeToUTCISO test above, via the updated wrapper
    const result = combineDateOnlyAndTimeToISOString("2026-03-06", "11:30", "America/Argentina/Buenos_Aires")
    expect(result).not.toBeNull()
    expect(new Date(result!).toISOString()).toBe("2026-03-06T14:30:00.000Z")
  })

  it("formatDateTimeInTZ displays an ART timestamp in local time", () => {
    // 2026-03-06T14:30:00Z = 11:30 in Buenos Aires (UTC-3)
    const result = formatDateTimeInTZ("2026-03-06T14:30:00Z", "America/Argentina/Buenos_Aires")
    expect(result).toBe("06 mar 2026 11:30")
  })

  it("derives date-only values from the configured timezone instead of UTC", () => {
    const lateNightUtc = new Date("2026-06-20T01:30:00.000Z")

    expect(getDateOnlyInTZ(lateNightUtc, "America/Argentina/Buenos_Aires")).toBe("2026-06-19")
  })

  it("formatDateTimeInTZ supports includeYear=false", () => {
    const result = formatDateTimeInTZ("2026-03-06T14:30:00Z", "America/Argentina/Buenos_Aires", { includeYear: false })
    expect(result).toBe("06 mar 11:30")
  })

  it("formatDateTimeInTZ returns '-' for invalid input", () => {
    expect(formatDateTimeInTZ("not-a-date", "America/Argentina/Buenos_Aires")).toBe("-")
  })

  // Un date-only no denota un instante. Leerlo como medianoche UTC lo corría al
  // día anterior en Buenos Aires y le inventaba una hora.
  it("formatDateTimeInTZ keeps a date-only value on its own day", () => {
    expect(formatDateTimeInTZ("2026-09-15", "America/Argentina/Buenos_Aires")).toBe("15 sep 2026")
  })

  it("formatDateTimeInTZ omits the time for a date-only value", () => {
    const formatted = formatDateTimeInTZ("2026-09-15", "America/Argentina/Buenos_Aires")
    expect(formatted).not.toMatch(/\d{2}:\d{2}/)
  })

  it("formatDateTimeInTZ honours includeYear for a date-only value", () => {
    expect(
      formatDateTimeInTZ("2026-09-15", "America/Argentina/Buenos_Aires", { includeYear: false }),
    ).toBe("15 sep")
  })

  it("formatDateTimeInTZ keeps converting a real timestamp to the target zone", () => {
    // 2026-09-16T01:30Z es todavía el 15 por la noche en Buenos Aires.
    expect(
      formatDateTimeInTZ("2026-09-16T01:30:00.000Z", "America/Argentina/Buenos_Aires"),
    ).toBe("15 sep 2026 22:30")
  })
})
