import { describe, it, expect } from "vitest"
import { computeProjectedKpis } from "./projected-kpi-utils"
import type { Transaction } from "@/lib/types"
import type { Account } from "@/lib/types"

function makeTransaction(overrides: Partial<Transaction>): Transaction {
  return {
    id: "1",
    category_id: null,
    description: null,
    amount_ars: 0,
    amount_usd_oficial: 0,
    amount_usd_crypto: 0,
    transaction_type: "expense",
    is_balance_deducting: false,
    transfer_direction: null,
    is_recurring: false,
    payment_method: null,
    is_tax_deductible: null,
    debt_name: null,
    is_gross_amount: false,
    transaction_date: "2026-07-01",
    month: 7,
    year: 2026,
    notes: null,
    created_by: null,
    updated_by: null,
    created_at: "2026-07-01T00:00:00Z",
    updated_at: "2026-07-01T00:00:00Z",
    is_projected: true,
    ...overrides,
  }
}

function makeAccount(overrides: Partial<Account>): Account {
  return {
    id: "included",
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
    created_by: null,
    updated_by: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  }
}

describe("computeProjectedKpis", () => {
  it("returns zeros for empty array", () => {
    const result = computeProjectedKpis([])
    expect(result.totalExpenses).toBe(0)
    expect(result.totalIncome).toBe(0)
    expect(result.balance).toBe(0)
    expect(result.unconfirmedCount).toBe(0)
  })

  it("sums expenses correctly", () => {
    const transactions = [
      makeTransaction({ transaction_type: "expense", amount_ars: 380000 }),
      makeTransaction({ transaction_type: "expense", amount_ars: 140000 }),
    ]
    const result = computeProjectedKpis(transactions)
    expect(result.totalExpenses).toBe(520000)
    expect(result.totalIncome).toBe(0)
    expect(result.balance).toBe(-520000)
    expect(result.unconfirmedCount).toBe(2)
  })

  it("sums income correctly", () => {
    const transactions = [makeTransaction({ transaction_type: "income", amount_ars: 900000 })]
    const result = computeProjectedKpis(transactions)
    expect(result.totalIncome).toBe(900000)
    expect(result.totalExpenses).toBe(0)
    expect(result.balance).toBe(900000)
  })

  it("computes net balance: income minus expenses", () => {
    const transactions = [
      makeTransaction({ transaction_type: "income", amount_ars: 900000 }),
      makeTransaction({ transaction_type: "expense", amount_ars: 520000 }),
    ]
    const result = computeProjectedKpis(transactions)
    expect(result.balance).toBe(380000)
  })

  it("counts transfers in unconfirmedCount but excludes from totals", () => {
    const transactions = [
      makeTransaction({ transaction_type: "transfer", amount_ars: 50000 }),
      makeTransaction({ transaction_type: "income", amount_ars: 100000 }),
    ]
    const result = computeProjectedKpis(transactions)
    expect(result.totalExpenses).toBe(0)
    expect(result.totalIncome).toBe(100000)
    expect(result.unconfirmedCount).toBe(2)
  })

  it("excludes projected movements assigned to accounts outside the balance perimeter", () => {
    const transactions = [
      makeTransaction({ transaction_type: "expense", amount_ars: 50_000, account_id: "excluded" }),
      makeTransaction({ transaction_type: "income", amount_ars: 100_000, account_id: "included" }),
    ]
    const accounts = [
      makeAccount({ id: "included", impacts_balance: true }),
      makeAccount({ id: "excluded", impacts_balance: false }),
    ]

    const result = computeProjectedKpis(transactions, accounts)
    expect(result.totalExpenses).toBe(0)
    expect(result.totalIncome).toBe(100_000)
    expect(result.balance).toBe(100_000)
  })

  it("counts projected transfers crossing into the balance perimeter", () => {
    const transactions = [
      makeTransaction({
        transaction_type: "transfer",
        amount_ars: 25_000,
        account_id: "excluded",
        destination_account_id: "included",
      }),
    ]
    const accounts = [
      makeAccount({ id: "included", impacts_balance: true }),
      makeAccount({ id: "excluded", impacts_balance: false }),
    ]

    expect(computeProjectedKpis(transactions, accounts).balance).toBe(25_000)
  })
})
