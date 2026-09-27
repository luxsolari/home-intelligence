import { describe, expect, it } from "vitest"
import {
  addDaysToDateOnly,
  combineDateOnlyAndTimeToISOString,
  daysUntilDateOnly,
  formatDateOnlyCompactAR,
  formatDateTimeInTZ,
  getDateOnlyInTZ,
  getDatePartsInTZ,
  getLocalTimeFromDateTime,
  isDateOnlyString,
  isValidTimeZone,
  naiveLocalTimeToUTCISO,
  normalizeDateOnly,
  normalizeTimeHHmm,
  parseDateOnly,
  parseDateOnlyToLocalDate,
  toDateOnlyStringFromDate,
  toTimeHHmmFromDate,
  arsToUsd,
  buildSubscriptionProjection,
  toMonthlyCost,
  getMilestoneProximity,
  prepareMilestones,
  sortMilestones,
  withinWindow,
  type Milestone,
} from "@/lib/date-utils"
import { COMMON_TIMEZONES } from "@/lib/constants"
import type { Subscription } from "@/lib/types"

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
  // --- TD-002 regression: date-only values must follow the household timezone,
  // --- never the runtime's. These would all have passed under TZ=AR and failed
  // --- under TZ=UTC with the old getFullYear()/getMonth()/getDate() helper.

  it("getDateOnlyInTZ resolves the evening rollover window in the household zone", () => {
    const AR = "America/Argentina/Buenos_Aires"
    // 22:30 on the 21st in Buenos Aires is already the 22nd in UTC.
    expect(getDateOnlyInTZ(new Date("2026-09-22T01:30:00.000Z"), AR)).toBe("2026-09-21")
    // 20:59 ART — comfortably inside the same day either way.
    expect(getDateOnlyInTZ(new Date("2026-09-21T23:59:00.000Z"), AR)).toBe("2026-09-21")
    // 21:00 ART exactly, the first minute UTC disagrees.
    expect(getDateOnlyInTZ(new Date("2026-09-22T00:00:00.000Z"), AR)).toBe("2026-09-21")
    // 00:01 ART on the 22nd — the day really has turned over.
    expect(getDateOnlyInTZ(new Date("2026-09-22T03:01:00.000Z"), AR)).toBe("2026-09-22")
  })

  it("getDateOnlyInTZ is independent of the runtime timezone", () => {
    // The assertion holds whatever TZ the test process runs under, because the
    // zone is an argument rather than ambient state. This is the whole fix.
    const instant = new Date("2026-09-22T01:30:00.000Z")
    expect(getDateOnlyInTZ(instant, "America/Argentina/Buenos_Aires")).toBe("2026-09-21")
    expect(getDateOnlyInTZ(instant, "UTC")).toBe("2026-09-22")
    expect(getDateOnlyInTZ(instant, "Asia/Tokyo")).toBe("2026-09-22")
  })

  it("getDateOnlyInTZ follows a DST-observing zone's midnight as the offset shifts", () => {
    // user_timezone is configurable, so a zone with DST has to work even though
    // Buenos Aires itself has been a fixed UTC-03:00 since 2009.
    // US spring-forward 2026: Mar 8, 02:00 EST -> 03:00 EDT, i.e. 07:00Z.
    const NY = "America/New_York"

    // Before the jump the zone is EST (-05:00), so its midnight sits at 05:00Z.
    expect(getDateOnlyInTZ(new Date("2026-03-08T04:59:00.000Z"), NY)).toBe("2026-03-07")
    expect(getDateOnlyInTZ(new Date("2026-03-08T05:00:00.000Z"), NY)).toBe("2026-03-08")

    // The transition instant itself stays on the 8th (01:59 EST -> 03:00 EDT).
    expect(getDateOnlyInTZ(new Date("2026-03-08T06:59:00.000Z"), NY)).toBe("2026-03-08")
    expect(getDateOnlyInTZ(new Date("2026-03-08T07:00:00.000Z"), NY)).toBe("2026-03-08")

    // After the jump the zone is EDT (-04:00), so its midnight has moved an
    // hour earlier in UTC — 04:00Z, not 05:00Z. A fixed-offset implementation
    // gets exactly this pair wrong.
    expect(getDateOnlyInTZ(new Date("2026-03-09T03:59:00.000Z"), NY)).toBe("2026-03-08")
    expect(getDateOnlyInTZ(new Date("2026-03-09T04:00:00.000Z"), NY)).toBe("2026-03-09")
  })

  it("addDaysToDateOnly walks the window boundary without touching a timezone", () => {
    // The read windows in investments.ts are built as getDateOnlyInTZ + this,
    // so the boundary lands on a real calendar day rather than a UTC instant.
    const today = getDateOnlyInTZ(new Date("2026-09-22T01:30:00.000Z"), "America/Argentina/Buenos_Aires")
    expect(today).toBe("2026-09-21")
    expect(addDaysToDateOnly(today, -90)).toBe("2026-06-23")
    expect(addDaysToDateOnly(today, -1)).toBe("2026-09-20")
    // Month and leap boundaries.
    expect(addDaysToDateOnly("2026-03-01", -1)).toBe("2026-02-28")
    expect(addDaysToDateOnly("2024-03-01", -1)).toBe("2024-02-29")
  })
  // --- TD-003 regression: "the current year/month" and "today" must come from
  // --- the household zone, and day counts must survive a DST transition.

  it("getDatePartsInTZ resolves the month boundary in the household zone", () => {
    const AR = "America/Argentina/Buenos_Aires"
    // 22:30 on 30 Sep in Buenos Aires is already 1 Oct in UTC. The projections
    // page keys its default month off this, so a UTC read moved the default on
    // for the last three hours of every month.
    expect(getDatePartsInTZ(new Date("2026-10-01T01:30:00.000Z"), AR)).toEqual({ year: 2026, month: 9, day: 30 })
    expect(getDatePartsInTZ(new Date("2026-10-01T01:30:00.000Z"), "UTC")).toEqual({ year: 2026, month: 10, day: 1 })
  })

  it("getDatePartsInTZ resolves the year boundary in the household zone", () => {
    const AR = "America/Argentina/Buenos_Aires"
    // 22:30 on 31 Dec 2026 in Buenos Aires is already 2027 in UTC.
    expect(getDatePartsInTZ(new Date("2027-01-01T01:30:00.000Z"), AR)).toEqual({ year: 2026, month: 12, day: 31 })
    expect(getDatePartsInTZ(new Date("2027-01-01T01:30:00.000Z"), "UTC")).toEqual({ year: 2027, month: 1, day: 1 })
  })

  it("getDatePartsInTZ reports month 1-indexed, unlike Date#getMonth", () => {
    // The 1-indexing is the whole reason callers convert explicitly; pin it so
    // nobody 'fixes' it into agreement with getMonth().
    expect(getDatePartsInTZ(new Date("2026-01-15T12:00:00.000Z"), "UTC").month).toBe(1)
    expect(getDatePartsInTZ(new Date("2026-12-15T12:00:00.000Z"), "UTC").month).toBe(12)
  })

  it("daysUntilDateOnly counts from today in the given zone", () => {
    const AR = "America/Argentina/Buenos_Aires"
    // 22:30 on 21 Sep in Buenos Aires, 22 Sep in UTC. Counting to the 22nd is
    // one day away for the household and zero for the server.
    const now = new Date("2026-09-22T01:30:00.000Z")
    expect(daysUntilDateOnly("2026-09-22", now, AR)).toBe(1)
    expect(daysUntilDateOnly("2026-09-21", now, AR)).toBe(0)
    expect(daysUntilDateOnly("2026-09-22", now, "UTC")).toBe(0)
  })

  it("daysUntilDateOnly stays exact across a DST fall-back", () => {
    // Local-midnight subtraction crosses a 25-hour DST day; UTC dates do not.
    const NY = "America/New_York"
    const now = new Date("2026-10-31T16:00:00.000Z") // noon on 31 Oct in New York
    expect(daysUntilDateOnly("2026-10-31", now, NY)).toBe(0)
    expect(daysUntilDateOnly("2026-11-01", now, NY)).toBe(1)
    expect(daysUntilDateOnly("2026-11-02", now, NY)).toBe(2)
    expect(daysUntilDateOnly("2026-11-08", now, NY)).toBe(8)
  })
  // --- TD-004: the timezone setting is only as good as what validates it.

  it("isValidTimeZone accepts real zones and rejects everything else", () => {
    expect(isValidTimeZone("America/Argentina/Buenos_Aires")).toBe(true)
    expect(isValidTimeZone("UTC")).toBe(true)
    expect(isValidTimeZone("Europe/Madrid")).toBe(true)
    // Intl throws RangeError on these rather than returning a flag, which is
    // why the predicate probes instead of pattern-matching.
    expect(isValidTimeZone("Not/AZone")).toBe(false)
    expect(isValidTimeZone("hello world")).toBe(false)
    expect(isValidTimeZone("")).toBe(false)
    expect(isValidTimeZone("   ")).toBe(false)
  })

  it("every timezone offered in the UI is one the application can actually use", () => {
    // Closes the loop between the picker and the validator: a typo in
    // COMMON_TIMEZONES would otherwise offer a household a zone that throws.
    for (const tz of COMMON_TIMEZONES) {
      expect(isValidTimeZone(tz.value), `${tz.value} (${tz.label})`).toBe(true)
    }
  })
})

function makeSubscription(overrides: Partial<Subscription>): Subscription {
  return {
    id: "sub-1",
    service_name: "Test",
    category: null,
    description: null,
    cost_usd: 0,
    cost_ars: 0,
    period: "monthly",
    payment_method: null,
    renewal_date: null,
    renewal_at: null,
    status: "activo",
    is_shared: false,
    trial_end_date: null,
    trial_end_at: null,
    created_by: null,
    updated_by: null,
    created_at: "2026-01-01T00:00:00.000Z",
    updated_at: "2026-01-01T00:00:00.000Z",
    ...overrides,
  }
}

describe("arsToUsd", () => {
  it("converts pesos to dollars using the real tarjeta rate, not a fixed 1000", () => {
    // Regression: peso subscriptions were being divided by a hardcoded 1000,
    // which understated the real ARS/USD tarjeta rate (~1976 on 2026-07-27)
    // and doubled the reported USD cost.
    expect(arsToUsd(430_000, 1_976)).toBeCloseTo(217.61, 2)
  })

  it("returns 0 when no rate is available instead of inventing a conversion", () => {
    expect(arsToUsd(430_000, 0)).toBe(0)
    expect(arsToUsd(430_000, -5)).toBe(0)
    expect(arsToUsd(430_000, Number.NaN)).toBe(0)
  })
})

describe("toMonthlyCost", () => {
  it("normalizes non-monthly periods to a monthly equivalent", () => {
    expect(toMonthlyCost(1200, "annual")).toBeCloseTo(100, 6)
  })
})

describe("buildSubscriptionProjection", () => {
  it("prices ARS-only monthly subscriptions using the tarjeta rate", () => {
    const subs = [makeSubscription({ cost_ars: 19_760, cost_usd: 0, period: "monthly" })]

    const { data } = buildSubscriptionProjection(subs, new Date("2026-07-28T12:00:00.000Z"), 1_976, "America/Argentina/Buenos_Aires")

    expect(data[0].base).toBeCloseTo(10, 6)
  })

  it("does not silently fall back to the old /1000 approximation when the rate is missing", () => {
    const subs = [makeSubscription({ cost_ars: 19_760, cost_usd: 0, period: "monthly" })]

    const { data } = buildSubscriptionProjection(subs, new Date("2026-07-28T12:00:00.000Z"), 0, "America/Argentina/Buenos_Aires")

    expect(data[0].base).toBe(0)
  })
  it("starts the projection in the household's month, not the server's", () => {
    // 22:30 on 30 Sep in Buenos Aires is already 1 Oct in UTC, so a server-zone
    // read would start the twelve-month window a month early. See TD-003.
    const subs = [{ period: "monthly", cost_usd: 10, cost_ars: 0, status: "activa" }] as never
    const instant = new Date("2026-10-01T01:30:00.000Z")

    const ar = buildSubscriptionProjection(subs, instant, 1_976, "America/Argentina/Buenos_Aires")
    expect(ar.data[0].label).toBe("sept")
    expect(ar.data[0].year).toBe(2026)
    expect(ar.data[0].month).toBe(8) // 0-indexed, September

    const utc = buildSubscriptionProjection(subs, instant, 1_976, "UTC")
    expect(utc.data[0].label).toBe("oct")
    expect(utc.data[0].month).toBe(9)
  })
})

const TODAY = "2026-09-17"

function milestone(overrides: Partial<Milestone> & { id: string; date: string }): Milestone {
  return {
    kind: "subscription",
    label: "Algo",
    ...overrides,
  }
}

describe("getMilestoneProximity", () => {
  it("reconoce lo vencido", () => {
    expect(getMilestoneProximity("2026-09-16", TODAY)).toBe("overdue")
  })

  it("reconoce el día de hoy", () => {
    expect(getMilestoneProximity(TODAY, TODAY)).toBe("today")
  })

  it("agrupa la semana entrante", () => {
    expect(getMilestoneProximity("2026-09-18", TODAY)).toBe("week")
    expect(getMilestoneProximity("2026-09-24", TODAY)).toBe("week")
  })

  it("deja fuera de la semana lo que cae al octavo día", () => {
    expect(getMilestoneProximity("2026-09-25", TODAY)).toBe("later")
  })

  it("no depende de la hora a la que se mire", () => {
    // El cálculo se ancla al mediodía local, así que el resultado es el mismo
    // se mire a las 00:30 o a las 23:30.
    expect(getMilestoneProximity("2026-09-18", TODAY)).toBe("week")
  })
})

describe("sortMilestones", () => {
  it("ordena por fecha", () => {
    const out = sortMilestones([
      milestone({ id: "b", date: "2026-10-01" }),
      milestone({ id: "a", date: "2026-09-20" }),
    ])
    expect(out.map((m) => m.id)).toEqual(["a", "b"])
  })

  it("desempata de forma estable dentro del mismo día", () => {
    const input = [
      milestone({ id: "2", date: TODAY, kind: "veraz", label: "Chequeo" }),
      milestone({ id: "1", date: TODAY, kind: "subscription", label: "Netflix" }),
      milestone({ id: "3", date: TODAY, kind: "subscription", label: "Adobe" }),
    ]
    // Mismo resultado sin importar el orden de entrada.
    expect(sortMilestones(input).map((m) => m.id)).toEqual(["3", "1", "2"])
    expect(sortMilestones([...input].reverse()).map((m) => m.id)).toEqual(["3", "1", "2"])
  })

  it("no muta la lista recibida", () => {
    const input = [milestone({ id: "b", date: "2026-10-01" }), milestone({ id: "a", date: "2026-09-20" })]
    sortMilestones(input)
    expect(input.map((m) => m.id)).toEqual(["b", "a"])
  })
})

describe("withinWindow", () => {
  it("deja lo que cae dentro de la ventana", () => {
    const out = withinWindow([milestone({ id: "a", date: "2026-10-01" })], TODAY, 45)
    expect(out).toHaveLength(1)
  })

  it("descarta lo que cae más allá", () => {
    const out = withinWindow([milestone({ id: "a", date: "2026-12-01" })], TODAY, 45)
    expect(out).toHaveLength(0)
  })

  it("conserva lo vencido, que importa justamente por estarlo", () => {
    const out = withinWindow([milestone({ id: "a", date: "2026-08-01" })], TODAY, 45)
    expect(out).toHaveLength(1)
  })

  it("incluye el último día de la ventana", () => {
    const out = withinWindow([milestone({ id: "a", date: "2026-11-01" })], TODAY, 45)
    expect(out).toHaveLength(1)
  })
})

describe("prepareMilestones", () => {
  it("recorta antes de limitar, para que lo cercano no quede afuera", () => {
    const items = [
      milestone({ id: "lejano", date: "2026-12-25" }),
      milestone({ id: "cercano", date: "2026-09-19" }),
      milestone({ id: "medio", date: "2026-10-05" }),
    ]
    const out = prepareMilestones(items, TODAY, { days: 45, limit: 2 })
    expect(out.map((m) => m.id)).toEqual(["cercano", "medio"])
  })

  it("devuelve todo lo de la ventana sin límite", () => {
    const items = [
      milestone({ id: "a", date: "2026-09-19" }),
      milestone({ id: "b", date: "2026-10-05" }),
    ]
    expect(prepareMilestones(items, TODAY, { days: 45 })).toHaveLength(2)
  })

  it("tolera una lista vacía", () => {
    expect(prepareMilestones([], TODAY)).toEqual([])
  })
})
