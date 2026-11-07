import { describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc, auth: { getUser: async () => ({ data: { user: { id: "user" } }, error: null }) } }) }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: async () => "all" }))
import { getAccountBalanceSnapshot } from "./account-balance-snapshot"
import { getBalancePageSnapshot } from "./balance-page"

describe("reference-date snapshot contracts", () => {
  it("requires a boolean database future flag for every requested date even without accounts", async () => {
    const day = { ars: 0, usd: 0, partial_ars: false, partial_usd: false, future: true }
    const data = { accounts: [], account_ids: [], balances: {}, balance_known: {}, days: { "2027-01-01": day }, has_ars: false, has_usd: false }
    mocks.rpc.mockResolvedValue({ data, error: null })
    expect((await getAccountBalanceSnapshot({ mine: false, dates: ["2027-01-01"] })).days["2027-01-01"].future).toBe(true)
    for (const invalid of [undefined, null, "false"]) {
      mocks.rpc.mockResolvedValue({ data: { ...data, days: { "2027-01-01": { ...day, future: invalid } } }, error: null })
      await expect(getAccountBalanceSnapshot({ mine: false, dates: ["2027-01-01"] })).rejects.toThrow("No se pudieron calcular los saldos")
    }
    mocks.rpc.mockResolvedValue({ data: { ...data, days: {} }, error: null })
    await expect(getAccountBalanceSnapshot({ mine: false, dates: ["2027-01-01"] })).rejects.toThrow("No se pudieron calcular los saldos")
  })

  it("exposes account and currency completeness and rejects missing flags", async () => {
    const data = { accounts: [{ id: "a" }], account_ids: ["a"], balances: { a: 0 }, balance_known: { a: false }, days: { "2026-01-01": { ars: 0, usd: 0, partial_ars: true, partial_usd: false, future: false } }, has_ars: true, has_usd: false }
    mocks.rpc.mockResolvedValue({ data, error: null })
    const result = await getAccountBalanceSnapshot({ mine: false, dates: ["2026-01-01"] })
    expect(result.balanceKnown.a).toBe(false)
    expect(result.days["2026-01-01"].partial_ars).toBe(true)
    mocks.rpc.mockResolvedValue({ data: { ...data, balance_known: {} }, error: null })
    await expect(getAccountBalanceSnapshot({ mine: false })).rejects.toThrow()
  })

  it("maps direct month closings and completeness rather than deriving balances from raw activity", async () => {
    const currencies = ["ars", "usd_oficial", "usd_crypto"]
    const data = {
      reference_date: "2026-11-07",
      periods: ["current", "previous", "scheduled", "year"].flatMap((name) => currencies.map((currency) => ({ name, currency, income: 0, expense: 0, transfer: 0, balance: 0, non_savings_income: 0, non_savings_expense: 0, non_savings_balance: 0 }))),
      cumulative: currencies.map((currency) => ({ currency, balance: 20, partial: currency !== "ars", carry_in: 0, carry_in_partial: true })),
      monthly_closings: Array.from({ length: 12 }, (_, i) => currencies.map((currency) => ({ label: `2026-${String(i + 1).padStart(2, "0")}`, currency, day: "2026-01-31", balance: 100 + i, partial: i === 0, future: false }))).flat(),
      first_transaction_date: null, undated_income_expense: { ars: true, usd_oficial: false, usd_crypto: false }, undated_transfer: { ars: false, usd_oficial: true, usd_crypto: false }, accounts: [], account_balances: {}, account_balance_known: {}, account_months: [], categories: [], report_months: [], report_categories: [], report_years: [], report_year_categories: [], investment: null,
    }
    mocks.rpc.mockResolvedValue({ data, error: null })
    const result = await getBalancePageSnapshot(2026, 1)
    expect(result.undatedIncomeExpense).toEqual({ ars: true, usd_oficial: false, usd_crypto: false })
    expect(result.undatedReportActivity).toEqual({ ars: true, usd_oficial: true, usd_crypto: false })
    expect(result.balancePartial).toEqual({ ars: false, usd_oficial: true, usd_crypto: true })
    expect(result.carryInPartial.ars).toBe(true)
    expect(result.monthlyClosings["2026-01"].balance.ars).toBe(100)
    expect(result.monthlyClosings["2026-01"].partial.ars).toBe(true)
    mocks.rpc.mockResolvedValue({ data: { ...data, monthly_closings: [] }, error: null })
    await expect(getBalancePageSnapshot(2026, 1)).rejects.toThrow()
  })
})
