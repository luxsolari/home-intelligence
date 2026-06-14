import { describe, expect, it } from "vitest"
import { computeNetBalance, computeRunningBalances } from "./cumulative-balance-utils"

const zero = { ars: 0, usd_oficial: 0, usd_crypto: 0 }

describe("computeNetBalance", () => {
  it("returns zero when all inputs are zero", () => {
    expect(computeNetBalance({ income: zero, expense: zero, transfer_deducting: zero })).toEqual(zero)
  })

  it("subtracts expense and transfer_deducting from income per currency", () => {
    expect(
      computeNetBalance({
        income:               { ars: 100_000, usd_oficial: 500, usd_crypto: 200 },
        expense:              { ars:  40_000, usd_oficial: 200, usd_crypto:  80 },
        transfer_deducting:   { ars:  10_000, usd_oficial:  50, usd_crypto:  20 },
      }),
    ).toEqual({ ars: 50_000, usd_oficial: 250, usd_crypto: 100 })
  })

  it("returns negative values when expenses exceed income", () => {
    expect(
      computeNetBalance({
        income:             { ars: 10_000, usd_oficial: 0, usd_crypto: 0 },
        expense:            { ars: 15_000, usd_oficial: 0, usd_crypto: 0 },
        transfer_deducting: zero,
      }),
    ).toEqual({ ars: -5_000, usd_oficial: 0, usd_crypto: 0 })
  })
})

describe("computeRunningBalances", () => {
  it("returns empty array for empty deltas", () => {
    expect(computeRunningBalances(zero, [])).toEqual([])
  })

  it("starts from carryIn and accumulates each delta", () => {
    const carryIn = { ars: 50_000, usd_oficial: 0, usd_crypto: 0 }
    const deltas = [
      { ars: 10_000, usd_oficial: 0, usd_crypto: 0 },
      { ars: -5_000, usd_oficial: 0, usd_crypto: 0 },
      { ars: 20_000, usd_oficial: 0, usd_crypto: 0 },
    ]
    expect(computeRunningBalances(carryIn, deltas)).toEqual([
      { ars: 60_000, usd_oficial: 0, usd_crypto: 0 },
      { ars: 55_000, usd_oficial: 0, usd_crypto: 0 },
      { ars: 75_000, usd_oficial: 0, usd_crypto: 0 },
    ])
  })

  it("handles multi-currency independently", () => {
    const carryIn = { ars: 1_000, usd_oficial: 100, usd_crypto: 50 }
    const deltas = [{ ars: -500, usd_oficial: 200, usd_crypto: -10 }]
    expect(computeRunningBalances(carryIn, deltas)).toEqual([
      { ars: 500, usd_oficial: 300, usd_crypto: 40 },
    ])
  })
})
