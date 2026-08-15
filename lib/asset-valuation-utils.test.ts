import { describe, expect, it } from "vitest"
import {
  QUANTITY_ASSET_TYPES,
  resolveAssetUnitPrice,
  resolveMovementAmount,
} from "./asset-valuation-utils"
import type { LiveUnitPrice } from "./types"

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
