import { describe, expect, it } from "vitest"
import {
  compareInvestmentHistory,
  investmentOperationDeletionDefaults,
  filterInvestmentHistory,
  buildInvestmentAccountDeletionPlan,
  buildInvestmentTransferMetadata,
  computeAccountCash,
  investmentRealizedContribution,
  splitCostBasis,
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
  estimateQuotedAmount,
  resolveAssetMovementDraft,
  resolveAssetValuation,
  hasUnknownRealizedCost,
  valuationChartPoint,
} from "./rules"
import type { Asset, ExchangeRate, InvestmentHistoryEntry, InvestmentMovement, LiveUnitPrice } from "@/lib/types"
import type { AssetMovementDraft, HistoryCorrectionContext } from "./rules"

describe("missing prices and unknown acquisition cost", () => {
  const position = { type: "crypto" as const, quantity: 2, cost_basis_ars: 0, cost_basis_usd: 0, stated_value_ars: null, stated_value_usd: null }
  it("plots known market values without inventing missing acquisition costs or prices", () => {
    const point = { recorded_at: "2026-11-04", value_ars: 24000, value_usd: 20, cost_ars: 0, cost_usd: 0 }
    expect(valuationChartPoint({ ...point, cost_basis_known: false }, "usd")).toMatchObject({ value: 20, cost: null })
    expect(valuationChartPoint({ ...point, valuation_complete: false }, "usd")).toMatchObject({ value: null, cost: null })
    expect(valuationChartPoint(point, "usd")).toMatchObject({ value: 20, cost: 0 })
  })
  it("does not present an unpriced credited reward as a priced zero-value holding", () => {
    expect(resolveAssetValuation(position, null)).toEqual({ value_ars: 0, value_usd: 0, price_unavailable: true })
    expect(resolveAssetValuation(position, { currency: "USD", price: 12 })).toEqual({ value_ars: 0, value_usd: 24, price_unavailable: false })
  })
  it("does not substitute purchase cost for a missing current quote", () => {
    expect(resolveAssetValuation({ ...position, cost_basis_usd: 100 }, null)).toMatchObject({ value_usd: 0, price_unavailable: true })
  })
  it("keeps genuine empty quantities at zero and rejects nonfinite reference prices", () => {
    expect(resolveAssetValuation({ ...position, quantity: 0 }, null)).toMatchObject({ value_usd: 0, price_unavailable: false })
    for (const price of [0, -1, NaN, Infinity]) expect(resolveAssetValuation(position, { currency: "USD", price }).price_unavailable).toBe(true)
  })
  it("distinguishes unknown disposal history from a known zero acquisition cost", () => {
    expect(hasUnknownRealizedCost({ type: "sell", asset_id: "held", cost_basis_known: false })).toBe(true)
    expect(hasUnknownRealizedCost({ type: "sell", asset_id: "reward", cost_basis_known: true })).toBe(false)
    expect(hasUnknownRealizedCost({ type: "income", asset_id: "reward", cost_basis_known: false })).toBe(false)
  })
  it("requires a declared value for physical holdings with unknown cost, preserving an explicit zero valuation", () => {
    const physical = { ...position, type: "hard_asset" as const, cost_basis_known: false }
    expect(resolveAssetValuation(physical, null).price_unavailable).toBe(true)
    expect(resolveAssetValuation({ ...physical, cost_basis_usd: 100 }, null)).toMatchObject({ value_usd: 0, price_unavailable: true })
    expect(resolveAssetValuation({ ...physical, stated_value_usd: 0 }, null)).toEqual({ value_ars: 0, value_usd: 0, price_unavailable: false })
    expect(resolveAssetValuation({ ...physical, stated_value_usd: 500 }, null).value_usd).toBe(500)
  })
  it("auto-fills the paid amount from units and quote, but preserves an actual manual pair", () => {
    const draft: AssetMovementDraft = { quantity: "2", amount: "", currency: "USD", lastEdited: "quantity", independent: false }
    expect(resolveAssetMovementDraft(draft, { currency: "USD", price: 12 }).amount).toBe("24.00")
    expect(resolveAssetMovementDraft({ ...draft, independent: true, amount: "19" }, { currency: "USD", price: 12 }).amount).toBe("19")
    expect(resolveAssetMovementDraft(draft, null).amount).toBe("")
  })
})

describe("cent-conserving cost basis splits", () => {
  it("rounds a half cent once and leaves the exact remainder", () => {
    expect(splitCostBasis(100.01, 50, 100)).toEqual({ removed: 50.01, remaining: 50 })
  })
  it("allocates a rounded network-fee share without creating a cent", () => {
    const moved = splitCostBasis(92.65, 10, 100)
    const fee = splitCostBasis(moved.removed, 1, 10)
    expect(moved).toEqual({ removed: 9.27, remaining: 83.38 })
    expect(fee).toEqual({ removed: 0.93, remaining: 8.34 })
    expect(Math.round((moved.remaining + fee.remaining + fee.removed) * 100)).toBe(9265)
  })
  it("conserves all cents across repeated fractional disposals", () => {
    const first = splitCostBasis(10.01, 1, 3)
    const second = splitCostBasis(first.remaining, 1, 2)
    const last = splitCostBasis(second.remaining, 1, 1)
    expect(Math.round((first.removed + second.removed + last.removed) * 100)).toBe(1001)
    expect(last.remaining).toBe(0)
  })
  it("handles stored eight-decimal units and the schema's maximum money size", () => {
    expect(splitCostBasis(999999999999.99, 0.00000001, 0.00000003)).toEqual({ removed: 333333333333.33, remaining: 666666666666.66 })
  })
  it("clamps a preview's incomplete or excessive quantity without inventing basis", () => {
    expect(splitCostBasis(100.01, 0, 100)).toEqual({ removed: 0, remaining: 100.01 })
    expect(splitCostBasis(100.01, 101, 100)).toEqual({ removed: 100.01, remaining: 0 })
  })
  it("rejects unusable stored amounts and zero total quantities", () => {
    expect(() => splitCostBasis(NaN, 1, 2)).toThrow()
    expect(() => splitCostBasis(-1, 1, 2)).toThrow()
    expect(() => splitCostBasis(1, 1, 0)).toThrow()
  })
})

describe("asset movement amount and quantity drafts", () => {
  const quote: LiveUnitPrice = { currency: "USD", price: 1.01 }
  const initial: AssetMovementDraft = { quantity: "", amount: "", currency: null, lastEdited: "amount", independent: false }
  it("derives units from the bill amount without assuming a stablecoin peg", () => {
    expect(resolveAssetMovementDraft({ ...initial, amount: "101" }, quote)).toMatchObject({ amount: "101", quantity: "100", currency: "USD" })
  })
  it("derives fiat from units and uses the selected conversion rate", () => {
    expect(resolveAssetMovementDraft({ ...initial, quantity: "100", currency: "ARS", lastEdited: "quantity" }, quote, 1500))
      .toMatchObject({ amount: "151500.00", quantity: "100", currency: "ARS" })
    expect(resolveAssetMovementDraft({ ...initial, amount: "151500", currency: "ARS" }, quote, 1500).quantity).toBe("100")
  })
  it("keeps execution amounts independent when explicitly selected", () => {
    expect(resolveAssetMovementDraft({ ...initial, quantity: "100", amount: "103", independent: true }, quote)).toMatchObject({ quantity: "100", amount: "103" })
  })
  it("requires both real amounts when a quote is unavailable", () => {
    expect(resolveAssetMovementDraft({ ...initial, amount: "103" }, null)).toMatchObject({ quantity: "", amount: "103" })
    expect(resolveAssetMovementDraft({ ...initial, amount: "103", quantity: "100" }, null)).toMatchObject({ quantity: "100", amount: "103" })
  })
  it("does not carry a prior operation's values into an empty draft", () => {
    expect(resolveAssetMovementDraft(initial, quote)).toMatchObject({ quantity: "", amount: "" })
    expect(resolveAssetMovementDraft({ ...initial, amount: "NaN" }, quote).quantity).toBe("")
  })
})

describe("operation quote estimates", () => {
  it("prices quantity using a real quote rather than assuming a stablecoin peg", () => {
    expect(estimateQuotedAmount(311.4851518, "USD", { currency: "USD", price: 1.01 })).toBeCloseTo(314.600003318)
    expect(estimateQuotedAmount(100, "USD", null)).toBeNull()
  })
  it("converts with the explicitly supplied rate and refuses missing or invalid cross rates", () => {
    expect(estimateQuotedAmount(2, "ARS", { currency: "USD", price: 10 }, 1500)).toBe(30000)
    expect(estimateQuotedAmount(2, "USD", { currency: "ARS", price: 15000 }, 1500)).toBe(20)
    expect(estimateQuotedAmount(2, "ARS", { currency: "USD", price: 10 })).toBeNull()
    expect(estimateQuotedAmount(2, "ARS", { currency: "USD", price: 10 }, 0)).toBeNull()
  })
  it("rejects nonfinite, negative, and unusable amounts", () => {
    expect(estimateQuotedAmount(Infinity, "USD", { currency: "USD", price: 1 })).toBeNull()
    expect(estimateQuotedAmount(-1, "USD", { currency: "USD", price: 1 })).toBeNull()
    expect(estimateQuotedAmount(1, "USD", { currency: "USD", price: 0 })).toBeNull()
    expect(estimateQuotedAmount(0, "USD", { currency: "USD", price: 1 })).toBe(0)
  })
})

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

  it("keeps a self-transfer neutral in both cash buckets", () => {
    expect(computeAccountCash("portfolio", [], [{ account_id: "portfolio", destination_account_id: "portfolio", amount_ars: 1000, amount_usd_oficial: 100 }])).toEqual({ ars: 0, usd: 0 })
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

  it("reports an unavailable buy_low valuation without the counterasset quote", () => {
    expect(resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: 1, counterUnitPriceUsd: null })).toEqual({
      value_ars: null,
      value_usd: null,
      price_unavailable: true,
    })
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

  it("reports an unavailable locked valuation rather than acquisition cost", () => {
    expect(resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: null })).toEqual({
      value_ars: null,
      value_usd: null,
      price_unavailable: true,
    })
  })

  it("treats nonpositive and nonfinite source or counter quotes as unavailable", () => {
    for (const quote of [0, -1, NaN, Infinity]) {
      expect(resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: quote, counterUnitPriceUsd: 80000 }))
        .toEqual({ value_ars: null, value_usd: null, price_unavailable: true })
      expect(resolveDualInvestmentLockedValue(buyLow, { sourceUnitPriceUsd: 1, counterUnitPriceUsd: quote }))
        .toEqual({ value_ars: null, value_usd: null, price_unavailable: true })
    }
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
    ])).toMatchObject({ oficial: 1545, crypto: 1612.51, mep: 1545 })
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


describe("investment history review", () => {
  const entry: InvestmentHistoryEntry = { id: "mov-a", kind: "movement", type: "expense", date: "2026-11-04", occurred_at: "2026-11-04T12:00:00Z", created_at: "2026-11-04T12:01:00Z", amount_ars: 0, amount_usd: 10, description: "Café y comisión", asset_id: "asset-a", asset_name: "USDT", category_name: "Alimentación" }
  const all = { query: "", type: "", assetId: "", from: "", to: "" }
  it("searches multiple accent-insensitive terms across stored fields and operation labels", () => {
    expect(filterInvestmentHistory([entry], { ...all, query: "GASTO cafe usdt alimentacion" })).toEqual([entry])
    expect(filterInvestmentHistory([entry], { ...all, query: "cafe venta" })).toEqual([])
  })
  it("combines inclusive date, type and identity filters without conflating equal asset names", () => {
    const other = { ...entry, id: "mov-b", asset_id: "asset-b" }
    expect(filterInvestmentHistory([entry, other], { ...all, from: entry.date!, to: entry.date!, type: "expense", assetId: "asset-a" })).toEqual([entry])
    expect(filterInvestmentHistory([entry], { ...all, from: "2026-11-05", to: "2026-11-04" })).toEqual([])
  })
  it("orders equal-day records by occurrence then creation then stable identity", () => {
    const createdLater = { ...entry, id: "mov-b", created_at: "2026-11-04T12:02:00Z" }
    const occurredLater = { ...entry, id: "mov-c", occurred_at: "2026-11-04T13:00:00Z" }
    const sameTime = { ...createdLater, id: "mov-z" }
    const expected = [occurredLater, sameTime, createdLater, entry]
    expect(filterInvestmentHistory([entry, sameTime, occurredLater, createdLater], all)).toEqual(expected)
    expect(filterInvestmentHistory([...expected].reverse(), all)).toEqual(expected)
    expect(compareInvestmentHistory(entry, entry)).toBe(0)
  })
  it("keeps business date ahead of timestamps and tolerates legacy missing timestamps", () => {
    const old = { ...entry, id: "old", date: "2026-11-03", occurred_at: "2026-11-05T12:00:00Z" }
    const legacy = { ...entry, id: "legacy", occurred_at: null, created_at: null }
    expect(filterInvestmentHistory([old, legacy, entry], all)).toEqual([entry, legacy, old])
  })
  it("finds a swap when filtering by its destination asset identity", () => {
    const swap = { ...entry, type: "swap", counter_asset_id: "asset-b", counter_asset_name: "BTC" }
    expect(filterInvestmentHistory([swap], { ...all, assetId: "asset-b", query: "btc" })).toEqual([swap])
  })
  it("does not mutate the source list while filtering or sorting", () => {
    const original = [{ ...entry, id: "mov-z" }, entry]
    const before = structuredClone(original)
    filterInvestmentHistory(original, all)
    expect(original).toEqual(before)
  })
})


describe("operation commission accounting", () => {
  const fee = { type: "fee" as const, asset_id: "payer", amount_ars: 0, amount_usd: -7, cost_basis_removed_ars: 0, cost_basis_removed_usd: 5, operation_component: "fee_acquisition" as const }
  it("keeps an asset-denominated fee out of cash even when it has a fiat reference", () => {
    expect(computeAccountCash("cartera", [{ ...fee }], [])).toEqual({ ars: 0, usd: 0 })
    expect(computeAccountCash("cartera", [{ ...fee, asset_id: null }], [])).toEqual({ ars: 0, usd: -7 })
  })
  it("capitalizes a fee-asset disposal at its reviewed value without dropping its removed basis", () => {
    expect(investmentRealizedContribution(fee)).toEqual({ realized_proceeds_ars: 0, realized_proceeds_usd: 7, realized_cost_ars: 0, realized_cost_usd: 5 })
  })
  it.each(["fee_expense", "fee_disposal", "fee_received"] as const)("does not invent proceeds for %s", (operation_component) => {
    expect(investmentRealizedContribution({ ...fee, operation_component })).toMatchObject({ realized_proceeds_usd: 0, realized_cost_usd: 5 })
  })
  it("deducts sale cash commissions in their original bucket without converting ARS into USD", () => {
    expect(investmentRealizedContribution({ ...fee, asset_id: null, amount_ars: -1000, amount_usd: 0, cost_basis_removed_usd: null, operation_component: "fee_disposal" })).toEqual({ realized_proceeds_ars: -1000, realized_proceeds_usd: 0, realized_cost_ars: 0, realized_cost_usd: 0 })
  })
})


describe("operation deletion defaults", () => {
  const stamp = "2026-11-04T12:00:00Z"
  let sequence = 0
  const position = (id: string, quantity: number, usd: number): Asset => ({ id, type: "crypto", quantity, cost_basis_ars: 0, cost_basis_usd: usd, updated_at: stamp, status: "open", current_unit_price_ars: null, current_unit_price_usd: null, stated_value_ars: null, stated_value_usd: null } as Asset)
  const movement = (input: Partial<InvestmentMovement>): InvestmentMovement => ({ id: `movement-${++sequence}`, operation_id: "operation", type: "buy", asset_id: "source", counter_asset_id: null, quantity_delta: 10, amount_ars: 0, amount_usd: -100, cost_basis_removed_ars: null, cost_basis_removed_usd: null, ...input } as InvestmentMovement)
  const context = (positions: Asset[], family: InvestmentMovement[]): Extract<HistoryCorrectionContext, { kind: "movement" }> => ({ kind: "movement", movement: family[0], pairedMovement: null, positions, contract: null, linkedMovements: family.slice(1).map((row) => ({ movement: row, contract: null })), mode: "allow" })
  it.each([2, 0])("reverses a purchase with a paid/free %s cash fee instead of preserving the current position", (fee) => {
    const result = investmentOperationDeletionDefaults(context([position("source", 110, 1100 + fee)], [movement({}), movement({ type: "fee", asset_id: null, counter_asset_id: "source", quantity_delta: null, amount_usd: -fee, operation_component: "fee_acquisition" })]))
    expect(result).toEqual([expect.objectContaining({ quantity: 100, costBasisUsd: 1000, status: "open", expectedUpdatedAt: stamp })])
  })
  it("restores net withheld units while removing the full gross acquisition basis", () => {
    const result = investmentOperationDeletionDefaults(context([position("source", 109, 1100)], [movement({}), movement({ type: "fee", quantity_delta: -1, amount_usd: 0, cost_basis_removed_usd: 0, operation_component: "fee_received" })]))
    expect(result?.[0]).toMatchObject({ quantity: 100, costBasisUsd: 1000 })
  })
  it("removes an entire credited reward when undoing its cash expense", () => {
    const result = investmentOperationDeletionDefaults(context([position("reward", 0.00001, 0)], [movement({ type: "expense", asset_id: null, quantity_delta: null, amount_usd: -10 }), movement({ type: "income", asset_id: "reward", quantity_delta: 0.00001, amount_usd: 1, operation_component: "cashback" })]))
    expect(result?.[0]).toMatchObject({ quantity: 0, costBasisUsd: 0, status: "closed" })
  })
  it("reverses basis on both the acquired holding and a separate fee-payer asset", () => {
    const result = investmentOperationDeletionDefaults(context([position("source", 110, 1107), position("payer", 49.5, 495)], [movement({}), movement({ type: "fee", asset_id: "payer", counter_asset_id: "source", quantity_delta: -0.5, amount_usd: -7, cost_basis_removed_usd: 5, operation_component: "fee_acquisition" })]))
    expect(result).toEqual([expect.objectContaining({ quantity: 100, costBasisUsd: 1000 }), expect.objectContaining({ quantity: 50, costBasisUsd: 500 })])
  })
  it("nets same-asset expense and cashback quantities without restoring spent basis twice", () => {
    const result = investmentOperationDeletionDefaults(context([position("source", 110, 900)], [movement({ type: "expense", quantity_delta: -10, cost_basis_removed_usd: 100 }), movement({ type: "income", quantity_delta: 20, amount_usd: 200, operation_component: "cashback" })]))
    expect(result?.[0]).toMatchObject({ quantity: 100, costBasisUsd: 1000 })
  })
  it("requires explicit reconciliation for actual later activity or missing transfer basis", () => {
    const main = movement({})
    expect(investmentOperationDeletionDefaults(context([position("source", 110, 1100)], [main, movement({ type: "sell", operation_id: "later" })]))).toBeNull()
    expect(investmentOperationDeletionDefaults(context([position("source", 110, 1100)], [movement({ type: "move" })]))).toBeNull()
  })
  it("does not clamp inconsistent or non-finite history into a plausible automatic balance", () => {
    expect(investmentOperationDeletionDefaults(context([position("source", 1, 1)], [movement({})]))).toBeNull()
    expect(investmentOperationDeletionDefaults(context([position("source", 110, 1100)], [movement({ quantity_delta: NaN })]))).toBeNull()
  })
})

describe("effective FX reference provenance", () => {
  const official = { rate_type: "usd_oficial" as const, buy_rate: 1000, sell_rate: 1100, source: "manual" as const, created_at: "2026-11-03T12:00:00Z" }
  const crypto = { rate_type: "usd_crypto" as const, buy_rate: 1200, sell_rate: 1300 }
  it.each([0, -1, NaN, Infinity])("uses Oficial value, label and timestamp when latest MEP is invalid: %s", (sell_rate) => {
    const result = resolveInvestmentRates([{ rate_type: "usd_mep", buy_rate: 0, sell_rate, source: "api", created_at: "2026-11-04T12:00:00Z" }, official, crypto])!
    expect(result.mep).toBe(1100)
    expect(result.references?.mep).toEqual({ label: "USD Oficial (sin referencia MEP) · ingresada a mano", recordedAt: official.created_at })
  })
  it("retains valid MEP provenance even when its number happens to equal Oficial", () => {
    const result = resolveInvestmentRates([{ rate_type: "usd_mep", buy_rate: 1000, sell_rate: 1100, source: "api", created_at: "2026-11-04T12:00:00Z" }, official, crypto])!
    expect(result.references?.mep?.label).toBe("USD MEP · fuente de cotizaciones")
    expect(result.references?.mep?.recordedAt).toBe("2026-11-04T12:00:00Z")
  })
})
