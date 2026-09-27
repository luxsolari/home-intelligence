import { describe, expect, it } from "vitest"
import {
  buildInvestmentAccountDeletionPlan,
  buildInvestmentTransferMetadata,
  computeAccountCash,
  getActiveInvestmentOperationAccounts,
  getInvestmentTransferUserNotes,
  getUserSelectableTransactionCategories,
  isAssetLinkedCardMovement,
  isInvestmentSystemTransactionCategory,
  QUANTITY_ASSET_TYPES,
  resolveAssetUnitPrice,
  resolveDualInvestmentLockedValue,
  resolveMovementAmount,
  rateValue,
  resolveInvestmentRates,
} from "./rules"
import type { ExchangeRate, LiveUnitPrice } from "@/lib/types"

describe("investment transfer helpers", () => {
  it("builds descriptive metadata for deposits created from Activos", () => {
    const metadata = buildInvestmentTransferMetadata({
      operation: "deposit",
      originName: "Santander Rio",
      destinationName: "Nexo",
      currency: "ARS",
      amount: 1_000_000,
      userNotes: null,
    })

    expect(metadata.description).toBe("Depósito a Nexo desde Santander Rio")
    expect(metadata.notes).toContain("Creado desde Activos")
    expect(metadata.notes).toContain("Origen: Santander Rio")
    expect(metadata.notes).toContain("Destino: Nexo")
    expect(metadata.notes).toContain("Monto: ARS 1.000.000,00")
  })

  it("preserves user notes while appending withdrawal details", () => {
    const metadata = buildInvestmentTransferMetadata({
      operation: "withdraw",
      originName: "Nexo",
      destinationName: "Mercado Pago",
      currency: "USD",
      amount: 250,
      userNotes: "Retiro parcial",
    })

    expect(metadata.description).toBe("Retiro de Nexo a Mercado Pago")
    expect(metadata.notes).toContain("Retiro parcial")
    expect(metadata.notes).toContain("Monto: USD 250,00")
    expect(getInvestmentTransferUserNotes(metadata.notes)).toBe("Retiro parcial")
  })

  it("does not duplicate generated transfer details when editing a transfer without user notes", () => {
    const metadata = buildInvestmentTransferMetadata({
      operation: "between",
      originName: "Binance",
      destinationName: "Nexo",
      currency: "USD",
      amount: 75,
      userNotes: null,
    })

    expect(getInvestmentTransferUserNotes(metadata.notes)).toBe("")
  })

  it("hides only investment system categories from manual transaction creation", () => {
    const visible = getUserSelectableTransactionCategories([
      { id: "normal", type: "transfer", is_system: false },
      { id: "own", type: "transfer", is_system: true, links_to_account_type: null, links_to_destination_account_type: null },
      { id: "to-reserve", type: "transfer", is_system: true, links_to_account_type: null, links_to_destination_account_type: "savings" },
      { id: "from-reserve", type: "transfer", is_system: true, links_to_account_type: "savings", links_to_destination_account_type: null },
      { id: "to-investment", type: "transfer", is_system: true, links_to_account_type: null, links_to_destination_account_type: "investment" },
      { id: "from-investment", type: "transfer", is_system: true, links_to_account_type: "investment", links_to_destination_account_type: null },
      { id: "expense", type: "expense", is_system: false },
    ], "transfer")

    expect(visible.map((category) => category.id)).toEqual(["normal", "own", "to-reserve", "from-reserve"])
  })

  it("keeps the existing investment system category visible only while editing that transaction", () => {
    const visible = getUserSelectableTransactionCategories(
      [
        { id: "normal", type: "transfer", is_system: false },
        { id: "system", type: "transfer", is_system: true, links_to_destination_account_type: "investment" },
      ],
      "transfer",
      "system",
    )

    expect(visible.map((category) => category.id)).toEqual(["normal", "system"])
  })

  it("detects only investment-linked system transaction categories", () => {
    expect(isInvestmentSystemTransactionCategory({ is_system: true, links_to_destination_account_type: "investment" })).toBe(true)
    expect(isInvestmentSystemTransactionCategory({ is_system: true, links_to_account_type: "investment" })).toBe(true)
    expect(isInvestmentSystemTransactionCategory({ is_system: true, links_to_destination_account_type: "savings" })).toBe(false)
    expect(isInvestmentSystemTransactionCategory({ is_system: true })).toBe(false)
    expect(isInvestmentSystemTransactionCategory({ is_system: false, links_to_destination_account_type: "investment" })).toBe(false)
  })

  it("exposes only active investment accounts for cash and asset operations", () => {
    const accounts = getActiveInvestmentOperationAccounts([
      { id: "active", type: "investment", is_active: true },
      { id: "closed", type: "investment", is_active: false },
      { id: "bank", type: "bank", is_active: true },
    ])

    expect(accounts.map((account) => account.id)).toEqual(["active"])
  })

  it("plans destructive deletion for every row tied to an investment account", () => {
    expect(buildInvestmentAccountDeletionPlan("account-1")).toEqual({
      transferAccountId: "account-1",
      transferDestinationAccountId: "account-1",
      movementAccountId: "account-1",
      assetAccountId: "account-1",
      accountId: "account-1",
    })
  })

  it("treats card expense/income tied to a specific asset as not touching the cash pool", () => {
    expect(isAssetLinkedCardMovement("expense", "asset-1")).toBe(true)
    expect(isAssetLinkedCardMovement("income", "asset-1")).toBe(true)
    expect(isAssetLinkedCardMovement("expense", null)).toBe(false)
    expect(isAssetLinkedCardMovement("income", null)).toBe(false)
    expect(isAssetLinkedCardMovement("buy", "asset-1")).toBe(false)
    expect(isAssetLinkedCardMovement("sell", "asset-1")).toBe(false)
  })

  it("computes available cash excluding asset-linked card expense/income (regression: false 'Efectivo insuficiente' on Binance buy)", () => {
    // Asset-backed card expenses must not reduce available ARS cash.
    const accountId = "binance-account"
    const assetId = "usdt-asset"

    const movements = [
      { type: "expense", asset_id: null, amount_ars: -219179.34, amount_usd: 0 }, // Gasto en efectivo (Youtube ARS)
      { type: "expense", asset_id: null, amount_ars: -820.66, amount_usd: 0 }, // Gasto en efectivo (Youtube ARS, resto)
      { type: "expense", asset_id: assetId, amount_ars: -14849.27, amount_usd: 0 }, // Gasto pagado con USDT
      { type: "expense", asset_id: assetId, amount_ars: -320113.44, amount_usd: 0 }, // Gasto pagado con USDT
      { type: "income", asset_id: assetId, amount_ars: 0, amount_usd: 206.66 }, // Reintegro acreditado en USDT
    ]

    const transfers = [
      { account_id: "banco", destination_account_id: accountId, amount_ars: 220000, amount_usd_oficial: 0 },
      { account_id: "banco", destination_account_id: accountId, amount_ars: 440507.23, amount_usd_oficial: 0 },
    ]

    const cash = computeAccountCash(accountId, movements, transfers)

    // Available ARS cash must equal what deposits minus cash-only expenses leave —
    // the asset-linked expenses must NOT reduce it, since they were paid from the
    // crypto position itself, not from cash.
    expect(cash.ars).toBeCloseTo(440507.23, 2)
    expect(cash.usd).toBeCloseTo(0, 6)
  })
})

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
