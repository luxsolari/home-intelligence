import { describe, expect, it } from "vitest"
import {
  calculateLiquidNetWorthFromAccounts, calculateNetWorthUsd,
  calculateEffectiveRates, recalculateCurrencyAmounts, updateCurrencyAmountFromDraft,
  type CurrencyAmounts, type CurrencyPins,
} from "@/lib/money-utils"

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

const rates = {
  oficialBuy: 1200,
  oficialSell: 1250,
  cryptoBuy: 1300,
  cryptoSell: 1320,
}

const unpinned: CurrencyPins = {
  ars: false,
  usdOficial: false,
  usdCrypto: false,
}

describe("multi-currency calculations", () => {
  it("preserves an intermediate decimal separator while editing an amount", () => {
    const result = updateCurrencyAmountFromDraft(
      "ars",
      "256.",
      { ars: 256, usdOficial: 0, usdCrypto: 0 },
      { ars: true, usdOficial: false, usdCrypto: false },
      rates,
    )

    expect(result.drafts.ars).toBe("256.")
    expect(result.values.ars).toBe(256)
    expect(result.drafts.usdOficial).toBe(String(result.values.usdOficial))
    expect(result.drafts.usdCrypto).toBe(String(result.values.usdCrypto))
  })

  it("converts ARS into both USD fields using sell rates", () => {
    expect(recalculateCurrencyAmounts(
      "ars",
      { ars: 132000, usdOficial: 0, usdCrypto: 0 },
      unpinned,
      rates,
    )).toEqual({
      ars: 132000,
      usdOficial: 105.6,
      usdCrypto: 100,
    })
  })

  it("converts USD Oficial into ARS and USD Crypto using buy then sell", () => {
    expect(recalculateCurrencyAmounts(
      "usdOficial",
      { ars: 0, usdOficial: 100, usdCrypto: 0 },
      unpinned,
      rates,
    )).toEqual({
      ars: 120000,
      usdOficial: 100,
      usdCrypto: 90.909091,
    })
  })

  it("converts USD Crypto into ARS and USD Oficial using buy then sell", () => {
    expect(recalculateCurrencyAmounts(
      "usdCrypto",
      { ars: 0, usdOficial: 0, usdCrypto: 100 },
      unpinned,
      rates,
    )).toEqual({
      ars: 130000,
      usdOficial: 104,
      usdCrypto: 100,
    })
  })

  it("preserves pinned overrides while recalculating unpinned fields", () => {
    const pins: CurrencyPins = { ars: false, usdOficial: true, usdCrypto: false }
    const values: CurrencyAmounts = { ars: 132000, usdOficial: 110, usdCrypto: 0 }

    expect(recalculateCurrencyAmounts("ars", values, pins, rates)).toEqual({
      ars: 132000,
      usdOficial: 110,
      usdCrypto: 100,
    })
  })

  it("calculates effective rates from overridden entered amounts", () => {
    expect(calculateEffectiveRates({
      ars: 142000,
      usdOficial: 100,
      usdCrypto: 95,
    })).toEqual({
      oficial: 1420,
      crypto: 1494.736842,
    })
  })
})
