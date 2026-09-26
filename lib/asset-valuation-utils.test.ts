import { describe, expect, it } from "vitest"
import {
  QUANTITY_ASSET_TYPES, resolveAssetUnitPrice, resolveDualInvestmentLockedValue,
  resolveMovementAmount, rateValue, resolveInvestmentRates,
} from "./asset-valuation-utils"
import type { ExchangeRate, LiveUnitPrice } from "./types"

describe("QUANTITY_ASSET_TYPES", () => {
  it("incluye solo los tipos que se miden por cantidad", () => {
    expect(QUANTITY_ASSET_TYPES).toEqual(["crypto", "stock", "cedear", "fci", "bond"])
  })
})

describe("resolveAssetUnitPrice", () => {
  it("usa el precio cripto sincronizado, en USD", () => {
    expect(resolveAssetUnitPrice("crypto", { cryptoPriceUsd: 65000 })).toEqual({
      currency: "USD",
      price: 65000,
    })
  })

  it("no cae al precio manual para cripto (espeja computeAssetCurrentValue)", () => {
    expect(
      resolveAssetUnitPrice("crypto", { manualUnitPriceUsd: 100, manualUnitPriceArs: 200 }),
    ).toBeNull()
  })

  it("devuelve null para cripto sin precio sincronizado", () => {
    expect(resolveAssetUnitPrice("crypto", { cryptoPriceUsd: null })).toBeNull()
  })

  // Divergencia deliberada respecto de < 0.25.0, donde un precio sincronizado
  // de 0 pasaba el chequeo `!= null` y valuaba la posición en 0. Ahora cuenta
  // como "sin precio" y cae al costo. Ver la nota en positive().
  it("trata un precio sincronizado de 0 como ausente, no como valor cero", () => {
    expect(resolveAssetUnitPrice("crypto", { cryptoPriceUsd: 0 })).toBeNull()
    expect(resolveAssetUnitPrice("stock", { marketPriceArs: 0 })).toBeNull()
  })

  it("descarta precios negativos", () => {
    expect(resolveAssetUnitPrice("crypto", { cryptoPriceUsd: -1 })).toBeNull()
    expect(resolveAssetUnitPrice("stock", { marketPriceArs: -5 })).toBeNull()
  })

  it("un precio de mercado en 0 cae al precio manual, no a cero", () => {
    expect(
      resolveAssetUnitPrice("stock", { marketPriceArs: 0, manualUnitPriceUsd: 12 }),
    ).toEqual({ currency: "USD", price: 12 })
  })

  it("prioriza el precio de mercado en ARS para activos bursátiles", () => {
    expect(
      resolveAssetUnitPrice("stock", { marketPriceArs: 1500, manualUnitPriceUsd: 9 }),
    ).toEqual({ currency: "ARS", price: 1500 })
  })

  it("cae al precio manual en USD cuando no hay precio de mercado", () => {
    expect(
      resolveAssetUnitPrice("cedear", { manualUnitPriceUsd: 9, manualUnitPriceArs: 8000 }),
    ).toEqual({ currency: "USD", price: 9 })
  })

  it("cae al precio manual en ARS como última opción", () => {
    expect(resolveAssetUnitPrice("bond", { manualUnitPriceArs: 8000 })).toEqual({
      currency: "ARS",
      price: 8000,
    })
  })

  it("devuelve null para tipos de valor declarado", () => {
    expect(resolveAssetUnitPrice("real_estate", { marketPriceArs: 1000 })).toBeNull()
    expect(resolveAssetUnitPrice("hard_asset", { manualUnitPriceUsd: 1000 })).toBeNull()
  })
})

describe("resolveMovementAmount", () => {
  const price: LiveUnitPrice = { currency: "USD", price: 2 }

  it("deriva cantidad × precio cuando no hay override", () => {
    expect(resolveMovementAmount(3, price)).toEqual({ currency: "USD", amount: 6 })
  })

  it("respeta el override manual por encima del precio en vivo", () => {
    expect(resolveMovementAmount(3, price, { currency: "ARS", amount: 5000 })).toEqual({
      currency: "ARS",
      amount: 5000,
    })
  })

  it("acepta un override en cero (gasto sin valor fiat)", () => {
    expect(resolveMovementAmount(3, price, { currency: "USD", amount: 0 })).toEqual({
      currency: "USD",
      amount: 0,
    })
  })

  it("devuelve null sin precio en vivo ni override", () => {
    expect(resolveMovementAmount(3, null)).toBeNull()
  })

  it("acepta un override cuando no hay precio en vivo", () => {
    expect(resolveMovementAmount(3, null, { currency: "ARS", amount: 100 })).toEqual({
      currency: "ARS",
      amount: 100,
    })
  })
})

describe("resolveDualInvestmentLockedValue", () => {
  // El contrato real que disparó el bug de la 0.26.2: 10.689 USDT bloqueados
  // contra un strike de BTC en 78.500.
  const buyLow = {
    direction: "buy_low" as const,
    principalQuantity: 10689,
    strikePrice: 78500,
    principalCostBasisArs: 0,
    principalCostBasisUsd: 8882.17,
  }

  const sellHigh = {
    direction: "sell_high" as const,
    principalQuantity: 0.5,
    strikePrice: 90000,
    principalCostBasisArs: 0,
    principalCostBasisUsd: 30000,
  }

  it("no multiplica el principal de un buy_low por el strike de la contraparte", () => {
    const value = resolveDualInvestmentLockedValue(buyLow, {
      sourceUnitPriceUsd: 1,
      counterUnitPriceUsd: 85000,
    })
    // Regresión directa: el bug devolvía max(1, 78500) × 10689 = 839.086.500.
    expect(value.value_usd).toBeCloseTo(10689, 2)
    expect(value.value_usd).toBeLessThan(11000)
  })

  it("buy_low fuera del strike conserva el principal intacto", () => {
    expect(
      resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: 1, counterUnitPriceUsd: 85000 })
        .value_usd,
    ).toBeCloseTo(10689, 2)
  })

  it("buy_low dentro del strike vale lo que vale la contraparte asignada", () => {
    // Con BTC en 70.000 te asignan a 78.500: recibís 10689/78500 = 0,13617 BTC,
    // que a precio de mercado valen 10689 × (70000/78500).
    const value = resolveDualInvestmentLockedValue(buyLow, {
      sourceUnitPriceUsd: 1,
      counterUnitPriceUsd: 70000,
    })
    expect(value.value_usd).toBeCloseTo(10689 * (70000 / 78500), 6)
    expect(value.value_usd).toBeCloseTo(9531.59, 2)
  })

  it("buy_low sin precio de contraparte cae al principal a su propio spot", () => {
    expect(
      resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: 1, counterUnitPriceUsd: null })
        .value_usd,
    ).toBeCloseTo(10689, 2)
  })

  it("sell_high clampea contra el strike, que cotiza el activo bloqueado", () => {
    expect(
      resolveDualInvestmentLockedValue(sellHigh, { sourceUnitPriceUsd: 100000 }).value_usd,
    ).toBeCloseTo(45000, 6)
  })

  it("sell_high por debajo del strike usa el spot", () => {
    expect(
      resolveDualInvestmentLockedValue(sellHigh, { sourceUnitPriceUsd: 80000 }).value_usd,
    ).toBeCloseTo(40000, 6)
  })

  it("sell_high ignora el precio de la contraparte", () => {
    expect(
      resolveDualInvestmentLockedValue(sellHigh, {
        sourceUnitPriceUsd: 80000,
        counterUnitPriceUsd: 1,
      }).value_usd,
    ).toBeCloseTo(40000, 6)
  })

  it("sin precio del activo bloqueado cae al costo base", () => {
    expect(resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: null })).toEqual({
      value_ars: 0,
      value_usd: 8882.17,
    })
  })

  it("trata un precio sincronizado en cero como sin precio", () => {
    expect(resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: 0 })).toEqual({
      value_ars: 0,
      value_usd: 8882.17,
    })
  })

  it("un strike no positivo no valua la posicion en cero", () => {
    expect(
      resolveDualInvestmentLockedValue({ ...sellHigh, strikePrice: 0 }, { sourceUnitPriceUsd: 80000 })
        .value_usd,
    ).toBeCloseTo(40000, 6)
  })

  it("el valor siempre queda en el balde USD", () => {
    expect(
      resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: 1, counterUnitPriceUsd: 70000 })
        .value_ars,
    ).toBe(0)
  })
})

const rate = (type: ExchangeRate["rate_type"], sell: number) => ({
  rate_type: type,
  buy_rate: sell - 10,
  sell_rate: sell,
})

describe("investment rate resolution", () => {
  it("uses the latest valid rates and only falls back to oficial for optional MEP", () => {
    expect(resolveInvestmentRates([
      rate("usd_crypto", 1612.51),
      rate("usd_crypto", 1600),
      rate("usd_oficial", 1545),
    ])).toEqual({ oficial: 1545, crypto: 1612.51, mep: 1545 })
  })

  it("does not invent a $1 rate when the required rows are missing", () => {
    expect(resolveInvestmentRates([])).toBeNull()
    expect(resolveInvestmentRates([rate("usd_oficial", 1545)])).toBeNull()
  })

  it("rejects an invalid latest crypto rate instead of using an older one", () => {
    expect(resolveInvestmentRates([
      rate("usd_crypto", 0),
      rate("usd_crypto", 1612.51),
      rate("usd_oficial", 1545),
    ])).toBeNull()
  })

  it("does not show a synthetic rate in Activos if invalid rates reach the client", () => {
    expect(() => rateValue({ oficial: 0, crypto: 0, mep: 0 }, "crypto"))
      .toThrow("Cotización no disponible")
  })
})
