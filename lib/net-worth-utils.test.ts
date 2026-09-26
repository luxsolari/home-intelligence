import { describe, expect, it } from "vitest"
import { calculateLiquidNetWorthFromAccounts, calculateNetWorthUsd } from "./net-worth-utils"

describe("net worth", () => {
  it("refuses to convert ARS when no valid exchange rate is available", () => {
    expect(() => calculateNetWorthUsd({
      liquid: { ars: 2_488_194.06, usd: -318.27 },
      investments: { ars: 2_658_962.02, usd: 7_202.47 },
      rate: 0,
    })).toThrow("Cotización ARS/USD no disponible")
  })

  it("adds account-native liquid balances and investment value using the selected ARS/USD rate", () => {
    const result = calculateNetWorthUsd({
      liquid: { ars: 1_970_412.71, usd: 0 },
      investments: { ars: 0, usd: 0 },
      rate: 1_511.7,
    })

    expect(result.liquidUsd).toBeCloseTo(1_303.4416, 4)
    expect(result.investmentsUsd).toBe(0)
    expect(result.totalUsd).toBeCloseTo(1_303.4416, 4)
  })

  it("exposes each component separately for UI explanations", () => {
    const result = calculateNetWorthUsd({
      liquid: { ars: 151_170, usd: 75 },
      investments: { ars: 302_340, usd: 200 },
      rate: 1_511.7,
    })

    expect(result.liquidArsUsd).toBeCloseTo(100, 6)
    expect(result.liquidDirectUsd).toBe(75)
    expect(result.investmentArsUsd).toBeCloseTo(200, 6)
    expect(result.investmentDirectUsd).toBe(200)
    expect(result.totalUsd).toBeCloseTo(575, 6)
  })

  it("uses all non-investment account-native balances regardless of balance perimeter", () => {
    const liquid = calculateLiquidNetWorthFromAccounts([
      { type: "bank", currency: "ARS", balance: 164_478.17 },
      { type: "bank", currency: "USD", balance: 0 },
      { type: "digital_wallet", currency: "ARS", balance: 20_000 },
      { type: "savings", currency: "ARS", balance: 30_000 },
      { type: "credit_card", currency: "ARS", balance: -26_039.2 },
      { type: "credit_card", currency: "USD", balance: -10 },
      { type: "investment", currency: "USD", balance: 999 },
      { type: "legacy", currency: "ARS", balance: 999_999 },
    ])

    expect(liquid.ars).toBe(188_438.97)
    expect(liquid.usd).toBe(-10)

    const result = calculateNetWorthUsd({
      liquid,
      investments: { ars: 0, usd: 0 },
      rate: 1_511.7,
    })

    expect(result.liquidArsUsd).toBeCloseTo(124.65, 2)
    expect(result.liquidDirectUsd).toBe(-10)
    expect(result.totalUsd).toBeCloseTo(114.65, 2)
  })
})
