import { describe, expect, it } from "vitest"
import {
  aggregateGlobalTotals,
  buildImpactsBalanceMap,
  calculateAccountBalances,
  calculateDayEndBalances,
  getBalancePerimeterTransferFactor,
  getCreditCardDebt,
  getGlobalBalanceFactor,
  canConvertAccountType,
  matchesRequiredAccountType,
  matchesTransferCounterparty,
  deriveTransferDestinationAmount,
  computeNetBalance,
  computeRunningBalances,
  calculateLiquidNetWorthFromAccounts,
  calculateNetWorthUsd,
  calculateEffectiveRates,
  recalculateCurrencyAmounts,
  updateCurrencyAmountFromDraft,
  type CurrencyAmounts,
  type CurrencyPins,
} from "@/lib/money-utils"
import type { Account } from "@/lib/types"

describe("cross-currency transfer drafts", () => {
  const rate = { buy_rate: 1000, sell_rate: 1200 }

  it("uses the sell quote for ARS to USD and the buy quote for USD to ARS", () => {
    expect(deriveTransferDestinationAmount("120000", "ARS", rate)).toBe("100.00")
    expect(deriveTransferDestinationAmount("100", "USD", rate)).toBe("100000.00")
  })

  it("recalculates automatic drafts from the latest input and quote", () => {
    expect(deriveTransferDestinationAmount("1210.50", "ARS", rate)).toBe("1.01")
    expect(deriveTransferDestinationAmount("1210.50", "ARS", { ...rate, sell_rate: 1000 })).toBe("1.21")
  })

  it("leaves incomplete or invalid transfers empty instead of inventing amounts", () => {
    expect(deriveTransferDestinationAmount("", "ARS", rate)).toBe("")
    expect(deriveTransferDestinationAmount("0", "ARS", rate)).toBe("")
    expect(deriveTransferDestinationAmount("Infinity", "ARS", rate)).toBe("")
    expect(deriveTransferDestinationAmount("100", null, rate)).toBe("")
    expect(deriveTransferDestinationAmount("100", "USD", null)).toBe("")
    expect(deriveTransferDestinationAmount("100", "ARS", { ...rate, sell_rate: 0 })).toBe("")
    expect(deriveTransferDestinationAmount("100", "USD", { ...rate, buy_rate: Number.NaN })).toBe("")
  })
})

function account(overrides: Partial<Account>): Account {
  return {
    id: "account-1",
    name: "Cuenta",
    type: "bank",
    currency: "ARS",
    initial_balance: 0,
    initial_balance_date: "2026-01-01",
    impacts_balance: true,
    color: "#000000",
    icon: "wallet",
    is_active: true,
    notes: null,
    created_by: "user-1",
    updated_by: "user-1",
    created_at: "",
    updated_at: "",
    ...overrides,
  }
}

describe("calculateAccountBalances", () => {
  it("applies income and expenses to a regular account", () => {
    const balances = calculateAccountBalances(
      [account({ initial_balance: 1000 })],
      [
        {
          transaction_type: "income",
          transaction_date: "2026-01-10",
          account_id: "account-1",
          destination_account_id: null,
          amount_ars: 500,
          amount_usd_oficial: 0,
        },
        {
          transaction_type: "expense",
          transaction_date: "2026-01-11",
          account_id: "account-1",
          destination_account_id: null,
          amount_ars: 200,
          amount_usd_oficial: 0,
        },
      ],
    )

    expect(balances["account-1"]).toBe(1300)
  })

  it("keeps credit-card debt as a negative signed balance", () => {
    const balances = calculateAccountBalances(
      [account({ id: "card", type: "credit_card" })],
      [
        {
          transaction_type: "expense",
          transaction_date: "2026-01-10",
          account_id: "card",
          destination_account_id: null,
          amount_ars: 120_000,
          amount_usd_oficial: 0,
        },
        {
          transaction_type: "transfer",
          transaction_date: "2026-01-20",
          account_id: "bank",
          destination_account_id: "card",
          amount_ars: 50_000,
          amount_usd_oficial: 0,
        },
      ],
    )

    expect(balances.card).toBe(-70_000)
    expect(getCreditCardDebt(balances.card)).toBe(70_000)
  })

  it("represents a credit-card overpayment as positive credit", () => {
    const balances = calculateAccountBalances(
      [account({ id: "card", type: "credit_card" })],
      [
        {
          transaction_type: "expense",
          transaction_date: "2026-01-10",
          account_id: "card",
          destination_account_id: null,
          amount_ars: 10_000,
          amount_usd_oficial: 0,
        },
        {
          transaction_type: "transfer",
          transaction_date: "2026-01-20",
          account_id: "bank",
          destination_account_id: "card",
          amount_ars: 15_000,
          amount_usd_oficial: 0,
        },
      ],
    )

    expect(balances.card).toBe(5_000)
    expect(getCreditCardDebt(balances.card)).toBe(0)
  })

  it("uses the native currency of each transfer endpoint", () => {
    const balances = calculateAccountBalances(
      [
        account({ id: "ars", currency: "ARS", initial_balance: 100_000 }),
        account({ id: "usd", currency: "USD", initial_balance: 0 }),
      ],
      [
        {
          transaction_type: "transfer",
          transaction_date: "2026-02-01",
          account_id: "ars",
          destination_account_id: "usd",
          amount_ars: 20_000,
          amount_usd_oficial: 20,
        },
      ],
    )

    expect(balances.ars).toBe(80_000)
    expect(balances.usd).toBe(20)
  })

  it("ignores movements before each account opening date", () => {
    const balances = calculateAccountBalances(
      [account({ initial_balance: 500, initial_balance_date: "2026-03-01" })],
      [
        {
          transaction_type: "expense",
          transaction_date: "2026-02-28",
          account_id: "account-1",
          destination_account_id: null,
          amount_ars: 100,
          amount_usd_oficial: 0,
        },
        {
          transaction_type: "expense",
          transaction_date: "2026-03-01",
          account_id: "account-1",
          destination_account_id: null,
          amount_ars: 50,
          amount_usd_oficial: 0,
        },
      ],
    )

    expect(balances["account-1"]).toBe(450)
  })

  it("does not double-count the generated opening-balance reconciliation", () => {
    const balances = calculateAccountBalances(
      [account({ initial_balance: 100_000 })],
      [
        {
          transaction_type: "income",
          transaction_date: "2026-01-01",
          account_id: "account-1",
          destination_account_id: null,
          amount_ars: 100_000,
          amount_usd_oficial: 0,
          is_account_opening_balance: true,
        },
      ],
    )

    expect(balances["account-1"]).toBe(100_000)
  })

  it("credits the destination account for an expense pseudotransfer such as a card payment", () => {
    const balances = calculateAccountBalances(
      [
        account({ id: "bank", initial_balance: 100_000 }),
        account({ id: "card", type: "credit_card", initial_balance: -70_000 }),
      ],
      [
        {
          transaction_type: "expense",
          transaction_date: "2026-01-15",
          account_id: "bank",
          destination_account_id: "card",
          amount_ars: 50_000,
          amount_usd_oficial: 0,
        },
      ],
    )

    expect(balances.bank).toBe(50_000)
    expect(balances.card).toBe(-20_000)
    expect(getCreditCardDebt(balances.card)).toBe(20_000)
  })

  it("keeps inactive accounts mathematically present", () => {
    const balances = calculateAccountBalances(
      [account({ id: "inactive", is_active: false, initial_balance: 100 })],
      [{
        transaction_type: "expense",
        transaction_date: "2026-01-02",
        account_id: "inactive",
        destination_account_id: null,
        amount_ars: 25,
        amount_usd_oficial: 0,
      }],
    )

    expect(balances.inactive).toBe(75)
  })
})

describe("calculateDayEndBalances", () => {
  const ars = account({ id: "ars-1", currency: "ARS", initial_balance: 1000, initial_balance_date: "2026-01-01" })
  const usd = account({ id: "usd-1", currency: "USD", initial_balance: 50, initial_balance_date: "2026-01-01" })

  const movements = [
    { transaction_type: "expense" as const, transaction_date: "2026-03-02", account_id: "ars-1", destination_account_id: null, amount_ars: 200, amount_usd_oficial: 0 },
    { transaction_type: "income" as const,  transaction_date: "2026-03-04", account_id: "ars-1", destination_account_id: null, amount_ars: 500, amount_usd_oficial: 0 },
    { transaction_type: "expense" as const, transaction_date: "2026-03-04", account_id: "usd-1", destination_account_id: null, amount_ars: 0,   amount_usd_oficial: 20 },
  ]

  it("accumulates the closing balance for each requested day", () => {
    const result = calculateDayEndBalances([ars], movements, ["2026-03-02", "2026-03-04"])
    expect(result["2026-03-02"].ars).toBe(800)
    expect(result["2026-03-04"].ars).toBe(1300)
  })

  it("carries the balance across a day without movements", () => {
    const result = calculateDayEndBalances([ars], movements, ["2026-03-03"])
    expect(result["2026-03-03"].ars).toBe(800)
  })

  it("returns the opening balance before any movement", () => {
    const result = calculateDayEndBalances([ars], movements, ["2026-02-01"])
    expect(result["2026-02-01"].ars).toBe(1000)
  })

  it("keeps currencies separate without conversion", () => {
    const result = calculateDayEndBalances([ars, usd], movements, ["2026-03-04"])
    expect(result["2026-03-04"]).toEqual({ ars: 1300, usd: 30, partial_ars: false, partial_usd: false })
  })

  it("does not depend on input order for dates or transactions", () => {
    const shuffled = [movements[2], movements[0], movements[1]]
    const result = calculateDayEndBalances([ars], shuffled, ["2026-03-04", "2026-03-02"])
    expect(result["2026-03-02"].ars).toBe(800)
    expect(result["2026-03-04"].ars).toBe(1300)
  })

  it("ignores movements before the account opening-balance date", () => {
    const late = account({ id: "ars-1", currency: "ARS", initial_balance: 1000, initial_balance_date: "2026-03-03" })
    const result = calculateDayEndBalances([late], movements, ["2026-03-04"])
    // The expense on day 02 is outside the perimeter; only day 04 income counts.
    expect(result["2026-03-04"].ars).toBe(1500)
  })

  it("ignores the opening reconciliation already included in the opening balance", () => {
    const opening = [
      { transaction_type: "income" as const, transaction_date: "2026-01-01", account_id: "ars-1", destination_account_id: null, amount_ars: 1000, amount_usd_oficial: 0, is_account_opening_balance: true },
    ]
    const result = calculateDayEndBalances([ars], opening, ["2026-01-01"])
    expect(result["2026-01-01"].ars).toBe(1000)
  })

  it("credits the destination account of a pseudotransfer", () => {
    const target = account({ id: "ars-2", currency: "ARS", initial_balance: 0, initial_balance_date: "2026-01-01" })
    const payment = [
      { transaction_type: "expense" as const, transaction_date: "2026-03-05", account_id: "ars-1", destination_account_id: "ars-2", amount_ars: 300, amount_usd_oficial: 0 },
    ]
    const result = calculateDayEndBalances([ars, target], payment, ["2026-03-05"])
    // It leaves one account and enters another; the combined total is unchanged.
    expect(result["2026-03-05"].ars).toBe(1000)
  })

  it("returns partial native-currency subtotals before an account reference", () => {
    const late = account({ id: "late", currency: "USD", initial_balance: 50, initial_balance_date: "2026-03-04" })
    const result = calculateDayEndBalances([ars, late], movements, ["2026-03-03", "2026-03-04"])
    expect(result["2026-03-03"]).toEqual({ ars: 800, usd: 0, partial_ars: false, partial_usd: true })
    expect(result["2026-03-04"]).toEqual({ ars: 1300, usd: 50, partial_ars: false, partial_usd: false })
  })

  it("marks an account with an undated actual movement unknown", () => {
    const undated = [{ transaction_type: "income" as const, transaction_date: null, account_id: "ars-1", destination_account_id: null, amount_ars: 100, amount_usd_oficial: 0 }]
    expect(calculateDayEndBalances([ars], undated, ["2026-03-04"])["2026-03-04"])
      .toEqual({ ars: 0, usd: 0, partial_ars: true, partial_usd: false })
  })

  it("returns an empty object without accounts or dates", () => {
    expect(calculateDayEndBalances([], movements, ["2026-03-04"])).toEqual({})
    expect(calculateDayEndBalances([ars], movements, [])).toEqual({})
  })
})

describe("getBalancePerimeterTransferFactor", () => {
  it("is neutral inside the same perimeter", () => {
    expect(getBalancePerimeterTransferFactor(true, true, true)).toBe(0)
    expect(getBalancePerimeterTransferFactor(false, false, true)).toBe(0)
  })

  it("subtracts when money leaves the perimeter", () => {
    expect(getBalancePerimeterTransferFactor(true, false, false)).toBe(-1)
  })

  it("adds when money enters the perimeter", () => {
    expect(getBalancePerimeterTransferFactor(false, true, false)).toBe(1)
  })

  it("uses the recorded transfer flag when account context is incomplete", () => {
    expect(getBalancePerimeterTransferFactor(true, null, true)).toBe(-1)
    expect(getBalancePerimeterTransferFactor(null, null, false)).toBe(0)
  })

  it("keeps a known excluded account outside the perimeter when the other endpoint is missing", () => {
    expect(getBalancePerimeterTransferFactor(false, null, true)).toBe(0)
    expect(getBalancePerimeterTransferFactor(null, false, true)).toBe(0)
  })
})

describe("buildImpactsBalanceMap", () => {
  it("uses the stored balance perimeter for each account", () => {
    const map = buildImpactsBalanceMap([
      { id: "bank-1", impacts_balance: true },
      { id: "reserve-1", impacts_balance: false },
    ])
    expect(map.get("bank-1")).toBe(true)
    expect(map.get("reserve-1")).toBe(false)
  })
})

describe("getGlobalBalanceFactor", () => {
  const perimeter = new Map([
    ["included", true],
    ["excluded", false],
  ])

  it("excludes income and expenses assigned to excluded accounts", () => {
    expect(getGlobalBalanceFactor({
      transaction_type: "income",
      account_id: "excluded",
      destination_account_id: null,
    }, perimeter)).toBe(0)
    expect(getGlobalBalanceFactor({
      transaction_type: "expense",
      account_id: "excluded",
      destination_account_id: null,
    }, perimeter)).toBe(0)
  })

  it("returns signed factors for included income and expenses", () => {
    expect(getGlobalBalanceFactor({
      transaction_type: "income",
      account_id: "included",
      destination_account_id: null,
    }, perimeter)).toBe(1)
    expect(getGlobalBalanceFactor({
      transaction_type: "expense",
      account_id: "included",
      destination_account_id: null,
    }, perimeter)).toBe(-1)
  })

  it("treats an expense pseudotransfer between two included accounts as balance-neutral", () => {
    expect(getGlobalBalanceFactor({
      transaction_type: "expense",
      account_id: "included",
      destination_account_id: "included",
    }, perimeter)).toBe(0)
  })

  it("still subtracts an expense pseudotransfer whose destination is excluded", () => {
    expect(getGlobalBalanceFactor({
      transaction_type: "expense",
      account_id: "included",
      destination_account_id: "excluded",
    }, perimeter)).toBe(-1)
  })
})

describe("aggregateGlobalTotals", () => {
  it("separates operational totals from opening and perimeter adjustments", () => {
    const totals = aggregateGlobalTotals(
      [
        {
          transaction_type: "income",
          transaction_date: "2026-01-01",
          account_id: "included",
          destination_account_id: null,
          amount_ars: 100,
          amount_usd_oficial: 0,
          is_account_opening_balance: true,
        },
        {
          transaction_type: "expense",
          transaction_date: "2026-01-02",
          account_id: "excluded",
          destination_account_id: null,
          amount_ars: 20,
          amount_usd_oficial: 0,
        },
        {
          transaction_type: "transfer",
          transaction_date: "2026-01-03",
          account_id: "included",
          destination_account_id: "excluded",
          amount_ars: 30,
          amount_usd_oficial: 0,
        },
      ],
      new Map([
        ["included", true],
        ["excluded", false],
      ]),
    )

    expect(totals.income.ars).toBe(0)
    expect(totals.expense.ars).toBe(0)
    expect(totals.balance.ars).toBe(70)
    expect(totals.transfer_deducting.ars).toBe(-70)
    expect(totals.transfer_deducting_non_savings.ars).toBe(30)
  })

  it("counts an expense pseudotransfer fully as a household expense without moving the global balance", () => {
    const totals = aggregateGlobalTotals(
      [
        {
          transaction_type: "expense",
          transaction_date: "2026-01-15",
          account_id: "included",
          destination_account_id: "included",
          amount_ars: 50_000,
          amount_usd_oficial: 0,
        },
      ],
      new Map([["included", true]]),
    )

    expect(totals.expense.ars).toBe(50_000)
    expect(totals.balance.ars).toBe(0)
  })
})

describe("account rules", () => {
  it("matches explicit transfer endpoint account types", () => {
    expect(matchesRequiredAccountType("savings", "savings")).toBe(true)
    expect(matchesRequiredAccountType("bank", "savings")).toBe(false)
    expect(matchesRequiredAccountType("bank", null)).toBe(true)
  })

  it("keeps savings transfer counterparties separate from savings accounts", () => {
    expect(matchesTransferCounterparty("bank", "savings")).toBe(true)
    expect(matchesTransferCounterparty("savings", "savings")).toBe(false)
    expect(matchesTransferCounterparty("cash", null)).toBe(true)
  })

  it("gates investment carteras the same way as savings", () => {
    expect(matchesTransferCounterparty("bank", "investment")).toBe(true)
    expect(matchesTransferCounterparty("investment", "investment")).toBe(false)
    expect(matchesTransferCounterparty("savings", "investment")).toBe(true)
  })

  it("blocks account type conversions between different types", () => {
    expect(canConvertAccountType("bank", "savings")).toEqual({
      allowed: false,
      reason: "Esta conversión de tipo de cuenta no está permitida",
    })
  })

  it("allows same-type 'conversion' (no-op)", () => {
    expect(canConvertAccountType("bank", "bank").allowed).toBe(true)
    expect(canConvertAccountType("savings", "savings").allowed).toBe(true)
  })
})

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
