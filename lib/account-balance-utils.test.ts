import { describe, expect, it } from "vitest"
import {
  aggregateGlobalTotals,
  calculateAccountBalances,
  getBalancePerimeterTransferFactor,
  getCreditCardDebt,
  getGlobalBalanceFactor,
} from "./account-balance-utils"
import type { Account } from "./types"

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
    cash_ars: 0,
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

  it("does not double-count internal transfers into investment cash pools", () => {
    const balances = calculateAccountBalances(
      [
        account({ id: "bank", currency: "USD", initial_balance: 500 }),
        account({ id: "portfolio", type: "investment", currency: "USD", initial_balance: 100 }),
      ],
      [
        {
          transaction_type: "transfer",
          transaction_date: "2026-02-01",
          account_id: "bank",
          destination_account_id: "portfolio",
          amount_ars: 0,
          amount_usd_oficial: 100,
          category: { is_internal_transfer: true },
        },
      ],
    )

    expect(balances.bank).toBe(400)
    expect(balances.portfolio).toBe(100)
  })

  it("does not double-count internal transfers out of investment cash pools", () => {
    const balances = calculateAccountBalances(
      [
        account({ id: "portfolio", type: "investment", currency: "USD", initial_balance: 100 }),
        account({ id: "bank", currency: "USD", initial_balance: 0 }),
      ],
      [
        {
          transaction_type: "transfer",
          transaction_date: "2026-02-01",
          account_id: "portfolio",
          destination_account_id: "bank",
          amount_ars: 0,
          amount_usd_oficial: 50,
          category: { is_internal_transfer: true },
        },
      ],
    )

    expect(balances.portfolio).toBe(100)
    expect(balances.bank).toBe(50)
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

  it("uses the legacy flag when account context is incomplete", () => {
    expect(getBalancePerimeterTransferFactor(true, null, true)).toBe(-1)
    expect(getBalancePerimeterTransferFactor(null, null, false)).toBe(0)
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
})

describe("aggregateGlobalTotals", () => {
  it("excludes asset deployments from global totals", () => {
    const transaction = {
      transaction_type: "expense" as const,
      transaction_date: "2026-06-19",
      account_id: "portfolio",
      destination_account_id: null,
      amount_ars: 370,
      amount_usd_oficial: 0,
      amount_usd_crypto: 0,
      is_asset_deployment: true,
    }

    const balances = calculateAccountBalances(
      [account({ id: "portfolio", type: "investment", initial_balance: 500 })],
      [transaction],
    )
    const totals = aggregateGlobalTotals([transaction], new Map([["portfolio", true]]))

    expect(balances.portfolio).toBe(130)
    expect(totals.income.ars).toBe(0)
    expect(totals.expense.ars).toBe(0)
    expect(totals.transfer.ars).toBe(0)
    expect(totals.balance.ars).toBe(0)
    expect(totals.transfer_deducting.ars).toBe(0)
    expect(totals.transfer_deducting_non_savings.ars).toBe(0)
  })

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
})
