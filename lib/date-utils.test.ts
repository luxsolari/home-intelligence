import { describe, expect, it } from "vitest"
import {
  addDaysToDateOnly,
  combineDateOnlyAndTimeToISOString,
  daysUntilDateOnly,
  formatDateOnlyCompactAR,
  getLocalTimeFromDateTime,
  isDateOnlyString,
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
})
