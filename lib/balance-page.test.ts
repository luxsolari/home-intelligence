import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), scope: vi.fn() }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: mocks.scope }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc, auth: { getUser: async () => ({ data: { user: { id: "user" } }, error: null }) } }) }))

import { getBalancePageSnapshot } from "./balance-page"

function response() {
  const currencies = ["ars", "usd_oficial", "usd_crypto"] as const
  const names = ["current", "previous", "scheduled", "year"] as const
  return {
    periods: names.flatMap((name) => currencies.map((currency) => ({ name, currency, income: 100, expense: 40, transfer: 20, balance: 60, non_savings_income: 100, non_savings_expense: 40, non_savings_balance: 60 }))),
    cumulative: currencies.map((currency) => ({ currency, balance: 60, carry_in: 20 })),
    first_transaction_date: "2026-01-01",
    accounts: [{ id: "account" }], account_balances: { account: 60 }, account_months: [{ id: "account", month: "2026-09", amount: 60 }],
    categories: [{ id: "category" }],
    report_months: [{ month: "2026-09", currency: "ars", income: 100, expenses: 40, transfers: 0, adjustment: 0 }],
    report_categories: [{ month: "2026-09", category_id: "category", currency: "ars", amount: 40 }],
    report_years: [{ year: 2026, currency: "ars", income: 100, expenses: 40, transfers: 0, adjustment: 10, opening_adjustment: 5 }],
    report_year_categories: [{ year: 2026, category_id: "category", currency: "ars", amount: 40 }],
  }
}

describe("page balance aggregation", () => {
  beforeEach(() => {
    mocks.scope.mockResolvedValue("mine")
    mocks.rpc.mockResolvedValue({ data: response(), error: null })
  })

  it("maps final database totals for the dashboard and both report views", async () => {
    const result = await getBalancePageSnapshot(2026, 9)
    expect(mocks.rpc).toHaveBeenCalledWith("balance_page_snapshot", { p_year: 2026, p_month: 9, p_mine: true, p_include_investments: false })
    expect(result.periods.current.balance.ars).toBe(60)
    expect(result.carryIn.ars).toBe(20)
    expect(result.months[8].categoryTotals.category.ars).toBe(40)
    expect(result.monthlyNets.account["2026-09"]).toBe(60)
    expect(result.years[2].totals.balance.ars).toBe(50)
    expect(result.years[2].balanceUsedPercent).toBe(45)
  })

  it("rejects incomplete totals rather than treating them as zero", async () => {
    const data = response()
    data.periods.pop()
    mocks.rpc.mockResolvedValue({ data, error: null })
    await expect(getBalancePageSnapshot(2026, 9)).rejects.toThrow("No se pudieron calcular los saldos")
  })

  it("uses investment cash and exchange rates from the same RPC result", async () => {
    mocks.rpc.mockResolvedValue({ data: { ...response(), investment: {
      cash_ars: 75, cash_usd: 2, assets: [], duals: [], crypto_coins: [], crypto_symbols: [], market_quotes: [],
      exchange_rates: [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }],
    } }, error: null })
    const result = await getBalancePageSnapshot(2026, 9, true)
    expect(result.investment?.total.cash_ars).toBe(75)
    expect(result.investment?.rates.crypto).toBe(1200)
    expect(mocks.rpc).toHaveBeenCalledWith("balance_page_snapshot", { p_year: 2026, p_month: 9, p_mine: true, p_include_investments: true })
  })
})
