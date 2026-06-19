import { describe, expect, it } from "vitest"
import {
  calculateEffectiveRates,
  recalculateCurrencyAmounts,
  type CurrencyAmounts,
  type CurrencyPins,
} from "./multi-currency-utils"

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
