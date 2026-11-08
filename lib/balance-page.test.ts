import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), scope: vi.fn() }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: mocks.scope }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc, auth: { getUser: async () => ({ data: { user: { id: "user" } }, error: null }) } }) }))

import { getBalancePageSnapshot } from "./balance-page"

function response() {
  const currencies = ["ars", "usd_oficial", "usd_crypto"] as const
  const names = ["current", "previous", "scheduled", "year"] as const
  return {
    reference_date: "2026-09-30",
    periods: names.flatMap((name) => currencies.map((currency) => ({ name, currency, income: 100, expense: 40, transfer: 20, balance: 60, non_savings_income: 100, non_savings_expense: 40, non_savings_balance: 60 }))),
    cumulative: currencies.map((currency) => ({ currency, balance: 60, partial: false, carry_in: 20, carry_in_partial: false })),
    monthly_closings: Array.from({ length: 12 }, (_, i) => currencies.map((currency) => ({
      label: `2026-${String(i + 1).padStart(2, "0")}`, currency, balance: 60, partial: false, future: false,
    }))).flat(),
    undated_income_expense: { ars: false, usd_oficial: false, usd_crypto: false },
    undated_transfer: { ars: false, usd_oficial: false, usd_crypto: false },
    first_transaction_date: "2026-01-01",
    accounts: [{ id: "account" }], account_balances: { account: 60 }, account_balance_known: { account: true }, account_months: [{ id: "account", month: "2026-09", amount: 60 }],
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

  it("maps optional period completeness by currency without changing totals", async () => {
    const data = response()
    const periods = data.periods.map((row) => ({ ...row, partial: row.name === "current" && row.currency === "usd_oficial" }))
    mocks.rpc.mockResolvedValue({ data: { ...data, periods }, error: null })
    const result = await getBalancePageSnapshot(2026, 9)
    expect(result.periods.current.partial).toEqual({ ars: false, usd_oficial: true, usd_crypto: false })
    expect(result.periods.previous.partial.usd_oficial).toBe(false)
    expect(result.periods.current.balance.usd_oficial).toBe(60)
    mocks.rpc.mockResolvedValue({ data, error: null })
    expect((await getBalancePageSnapshot(2026, 9)).periods.current.partial.usd_oficial).toBe(false)
  })

  it("uses the database reference date for an unspecified dashboard period", async () => {
    mocks.rpc.mockResolvedValue({ data: { ...response(), reference_date: "2026-09-30" }, error: null })
    const result = await getBalancePageSnapshot(null, null)
    expect(result.referenceDate).toBe("2026-09-30")
    expect(result.months[8].month).toBe("2026-09")
    expect(mocks.rpc).toHaveBeenCalledWith("balance_page_snapshot", { p_year: null, p_month: null, p_mine: true, p_include_investments: false })
  })

  it("rejects missing or malformed database dates instead of using the application clock", async () => {
    for (const reference_date of [null, "2026-02-30", "not-a-date"]) {
      mocks.rpc.mockResolvedValue({ data: { ...response(), reference_date }, error: null })
      await expect(getBalancePageSnapshot(null, null)).rejects.toThrow("No se pudo verificar la fecha del hogar")
    }
  })

  it("rejects incomplete totals rather than treating them as zero", async () => {
    const data = response()
    data.periods.pop()
    mocks.rpc.mockResolvedValue({ data, error: null })
    await expect(getBalancePageSnapshot(2026, 9)).rejects.toThrow("No se pudieron calcular los saldos")
  })

  it("uses investment cash and exchange rates from the same RPC result", async () => {
    mocks.rpc.mockResolvedValue({ data: { ...response(), investment: {
      future_event_review: false, cash_ars: 75, cash_usd: 2, cash_ars_partial: false, cash_usd_partial: false, assets: [], duals: [], crypto_coins: [], crypto_symbols: [], market_quotes: [],
      exchange_rates: [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }],
    } }, error: null })
    const result = await getBalancePageSnapshot(2026, 9, true)
    expect(result.investment?.total.cash_ars).toBe(75)
    expect(result.investment?.rates.crypto).toBe(1200)
    expect(mocks.rpc).toHaveBeenCalledWith("balance_page_snapshot", { p_year: 2026, p_month: 9, p_mine: true, p_include_investments: true })
  })
})
