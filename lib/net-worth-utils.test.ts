import { describe, expect, it } from "vitest"
import { calculateNetWorthUsd } from "./net-worth-utils"

describe("net worth", () => {
  it("adds liquid balances and investment value using the selected ARS/USD rate", () => {
    const result = calculateNetWorthUsd({
      liquid: { ars: 1_970_412.71, usd_oficial: 1_310.97, usd_crypto: 1_284.74 },
      investments: { ars: 0, usd: 0 },
      rate: 1_511.7,
    })

    expect(result.liquidUsd).toBeCloseTo(3_899.1516, 4)
    expect(result.investmentsUsd).toBe(0)
    expect(result.totalUsd).toBeCloseTo(3_899.1516, 4)
  })

  it("exposes each component separately for UI explanations", () => {
    const result = calculateNetWorthUsd({
      liquid: { ars: 151_170, usd_oficial: 50, usd_crypto: 25 },
      investments: { ars: 302_340, usd: 200 },
      rate: 1_511.7,
    })

    expect(result.liquidArsUsd).toBeCloseTo(100, 6)
    expect(result.liquidDirectUsd).toBe(75)
    expect(result.investmentArsUsd).toBeCloseTo(200, 6)
    expect(result.investmentDirectUsd).toBe(200)
    expect(result.totalUsd).toBeCloseTo(575, 6)
  })
})
