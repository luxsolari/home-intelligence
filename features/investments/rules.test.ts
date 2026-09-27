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
  it("includes only quantity-based asset types", () => {
    expect(QUANTITY_ASSET_TYPES).toEqual(["crypto", "stock", "cedear", "fci", "bond"])
  })
})

describe("resolveAssetUnitPrice", () => {
  it("uses the synced USD crypto price", () => {
    expect(resolveAssetUnitPrice("crypto", { cryptoPriceUsd: 65000 })).toEqual({
      currency: "USD",
      price: 65000,
    })
  })

  it("does not fall back to a manual crypto price, matching computeAssetCurrentValue", () => {
    expect(
      resolveAssetUnitPrice("crypto", { manualUnitPriceUsd: 100, manualUnitPriceArs: 200 }),
    ).toBeNull()
  })

  it("returns null for crypto without a synced price", () => {
    expect(resolveAssetUnitPrice("crypto", { cryptoPriceUsd: null })).toBeNull()
  })

  // Before 0.25.0, a synced zero passed `!= null` and valued a position at
  // zero. It now counts as unavailable and falls back to cost.
  it("treats a synced zero price as unavailable", () => {
    expect(resolveAssetUnitPrice("crypto", { cryptoPriceUsd: 0 })).toBeNull()
    expect(resolveAssetUnitPrice("stock", { marketPriceArs: 0 })).toBeNull()
  })

  it("rejects negative prices", () => {
    expect(resolveAssetUnitPrice("crypto", { cryptoPriceUsd: -1 })).toBeNull()
    expect(resolveAssetUnitPrice("stock", { marketPriceArs: -5 })).toBeNull()
  })

  it("falls back to the manual price when the market price is zero", () => {
    expect(
      resolveAssetUnitPrice("stock", { marketPriceArs: 0, manualUnitPriceUsd: 12 }),
    ).toEqual({ currency: "USD", price: 12 })
  })

  it("prefers the ARS market price for listed assets", () => {
    expect(
      resolveAssetUnitPrice("stock", { marketPriceArs: 1500, manualUnitPriceUsd: 9 }),
    ).toEqual({ currency: "ARS", price: 1500 })
  })

  it("falls back to the manual USD price without a market quote", () => {
    expect(
      resolveAssetUnitPrice("cedear", { manualUnitPriceUsd: 9, manualUnitPriceArs: 8000 }),
    ).toEqual({ currency: "USD", price: 9 })
  })

  it("uses the manual ARS price as the last fallback", () => {
    expect(resolveAssetUnitPrice("bond", { manualUnitPriceArs: 8000 })).toEqual({
      currency: "ARS",
      price: 8000,
    })
  })

  it("returns null for declared-value asset types", () => {
    expect(resolveAssetUnitPrice("real_estate", { marketPriceArs: 1000 })).toBeNull()
    expect(resolveAssetUnitPrice("hard_asset", { manualUnitPriceUsd: 1000 })).toBeNull()
  })
})

describe("resolveMovementAmount", () => {
  const price: LiveUnitPrice = { currency: "USD", price: 2 }

  it("derives quantity times price without an override", () => {
    expect(resolveMovementAmount(3, price)).toEqual({ currency: "USD", amount: 6 })
  })

  it("prefers a manual override over the live price", () => {
    expect(resolveMovementAmount(3, price, { currency: "ARS", amount: 5000 })).toEqual({
      currency: "ARS",
      amount: 5000,
    })
  })

  it("accepts a zero override for an expense without fiat value", () => {
    expect(resolveMovementAmount(3, price, { currency: "USD", amount: 0 })).toEqual({
      currency: "USD",
      amount: 0,
    })
  })

  it("returns null without a live price or override", () => {
    expect(resolveMovementAmount(3, null)).toBeNull()
  })

  it("accepts an override when no live price exists", () => {
    expect(resolveMovementAmount(3, null, { currency: "ARS", amount: 100 })).toEqual({
      currency: "ARS",
      amount: 100,
    })
  })
})

describe("resolveDualInvestmentLockedValue", () => {
  // Regression case from 0.26.2: 10,689 USDT locked against a BTC strike
  // of 78,500.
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

  it("does not multiply buy_low principal by the counterasset strike", () => {
    const value = resolveDualInvestmentLockedValue(buyLow, {
      sourceUnitPriceUsd: 1,
      counterUnitPriceUsd: 85000,
    })
    // The bug returned max(1, 78500) × 10689 = 839,086,500.
    expect(value.value_usd).toBeCloseTo(10689, 2)
    expect(value.value_usd).toBeLessThan(11000)
  })

  it("keeps buy_low principal intact outside the strike", () => {
    expect(
      resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: 1, counterUnitPriceUsd: 85000 })
        .value_usd,
    ).toBeCloseTo(10689, 2)
  })

  it("values buy_low inside the strike at the assigned counterasset value", () => {
    // At a 70,000 BTC spot and 78,500 strike, 10,689/78,500 BTC is worth
    // 10,689 × (70,000/78,500) at spot.
    const value = resolveDualInvestmentLockedValue(buyLow, {
      sourceUnitPriceUsd: 1,
      counterUnitPriceUsd: 70000,
    })
    expect(value.value_usd).toBeCloseTo(10689 * (70000 / 78500), 6)
    expect(value.value_usd).toBeCloseTo(9531.59, 2)
  })

  it("falls back to principal spot when buy_low has no counterasset quote", () => {
    expect(
      resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: 1, counterUnitPriceUsd: null })
        .value_usd,
    ).toBeCloseTo(10689, 2)
  })

  it("caps sell_high at the strike that quotes the locked asset", () => {
    expect(
      resolveDualInvestmentLockedValue(sellHigh, { sourceUnitPriceUsd: 100000 }).value_usd,
    ).toBeCloseTo(45000, 6)
  })

  it("uses spot below the sell_high strike", () => {
    expect(
      resolveDualInvestmentLockedValue(sellHigh, { sourceUnitPriceUsd: 80000 }).value_usd,
    ).toBeCloseTo(40000, 6)
  })

  it("ignores the counterasset price for sell_high", () => {
    expect(
      resolveDualInvestmentLockedValue(sellHigh, {
        sourceUnitPriceUsd: 80000,
        counterUnitPriceUsd: 1,
      }).value_usd,
    ).toBeCloseTo(40000, 6)
  })

  it("falls back to cost basis without a locked-asset price", () => {
    expect(resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: null })).toEqual({
      value_ars: 0,
      value_usd: 8882.17,
    })
  })

  it("treats a synced zero as no price", () => {
    expect(resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: 0 })).toEqual({
      value_ars: 0,
      value_usd: 8882.17,
    })
  })

  it("does not value the position at zero for a nonpositive strike", () => {
    expect(
      resolveDualInvestmentLockedValue({ ...sellHigh, strikePrice: 0 }, { sourceUnitPriceUsd: 80000 })
        .value_usd,
    ).toBeCloseTo(40000, 6)
  })

  it("always assigns the value to the USD bucket", () => {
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
