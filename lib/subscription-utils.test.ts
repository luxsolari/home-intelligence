import { describe, expect, it } from "vitest"
import { arsToUsd, buildSubscriptionProjection, toMonthlyCost } from "./subscription-utils"
import type { Subscription } from "./types"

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

    const { data } = buildSubscriptionProjection(subs, new Date("2026-07-28T12:00:00.000Z"), 1_976)

    expect(data[0].base).toBeCloseTo(10, 6)
  })

  it("does not silently fall back to the old /1000 approximation when the rate is missing", () => {
    const subs = [makeSubscription({ cost_ars: 19_760, cost_usd: 0, period: "monthly" })]

    const { data } = buildSubscriptionProjection(subs, new Date("2026-07-28T12:00:00.000Z"), 0)

    expect(data[0].base).toBe(0)
  })
})
