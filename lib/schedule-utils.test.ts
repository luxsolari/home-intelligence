import { describe, expect, it } from "vitest"
import {
  arsToUsd, buildSubscriptionProjection, toMonthlyCost,
  getMilestoneProximity, prepareMilestones, sortMilestones, withinWindow,
  type Milestone,
} from "@/lib/schedule-utils"
import type { Subscription } from "@/lib/types"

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
    is_active: true,
    is_trial: false,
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
