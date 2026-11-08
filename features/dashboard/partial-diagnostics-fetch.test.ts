import { describe, expect, it, vi } from "vitest"
const mocks = vi.hoisted(() => ({ rpc: vi.fn(), scope: vi.fn() }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: mocks.scope }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc, auth: { getUser: async () => ({ data: { user: { id: "user" } }, error: null }) } }) }))
import { getBalancePageSnapshot } from "@/lib/balance-page"

function snapshot(partial: boolean) {
  const currencies = ["ars", "usd_oficial", "usd_crypto"]
  return { reference_date: "2026-09-30", periods: ["current", "previous", "scheduled", "year"].flatMap((name) => currencies.map((currency) => ({ name, currency, income: 0, expense: 0, transfer: 0, balance: 0, non_savings_income: 0, non_savings_expense: 0, non_savings_balance: 0 }))), cumulative: currencies.map((currency) => ({ currency, balance: 0, partial: partial && currency === "ars", carry_in: 0, carry_in_partial: false })), monthly_closings: Array.from({ length: 12 }, (_, i) => currencies.map((currency) => ({ label: `2026-${String(i + 1).padStart(2, "0")}`, currency, balance: 0, partial: false, future: false }))).flat(), undated_income_expense: { ars: false, usd_oficial: false, usd_crypto: false }, undated_transfer: { ars: false, usd_oficial: false, usd_crypto: false }, first_transaction_date: null, accounts: [], account_balances: {}, account_balance_known: {}, account_months: [], categories: [], report_months: [], report_categories: [], report_years: [], report_year_categories: [], investment: { future_event_review: false, cash_ars: 0, cash_usd: 0, cash_ars_partial: false, cash_usd_partial: false, assets: [], duals: [], crypto_coins: [], crypto_symbols: [], market_quotes: [], exchange_rates: [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }] } }
}
describe("consulta de diagnóstico del dashboard", () => {
  it.each(["mine", "all"])("mantiene el alcance %s y tolera errores de acceso", async (scope) => {
    mocks.rpc.mockReset(); mocks.scope.mockResolvedValue(scope)
    mocks.rpc.mockImplementation(async (name: string) => name === "balance_page_snapshot" ? { data: snapshot(true), error: null } : { data: null, error: { message: "restricted" } })
    const result = await getBalancePageSnapshot(null, null, true)
    expect(mocks.rpc).toHaveBeenCalledWith("partial_balance_diagnostics", { p_year: 2026, p_month: 9, p_mine: scope === "mine" })
    expect(result.diagnostics).toEqual({ status: "unavailable" })
  })
  it.each(["mine", "all"])("consulta una sola vez los motivos de períodos parciales con el alcance %s", async (scope) => {
    mocks.rpc.mockReset(); mocks.scope.mockResolvedValue(scope)
    const data = snapshot(false)
    Object.assign(data.periods.find((row) => row.name === "scheduled" && row.currency === "ars")!, { partial: true })
    mocks.rpc.mockImplementation(async (name: string) => name === "balance_page_snapshot" ? { data, error: null } : { data: [], error: null })
    const result = await getBalancePageSnapshot(null, null, true)
    expect(mocks.rpc).toHaveBeenCalledWith("partial_period_diagnostics", { p_year: 2026, p_month: 9, p_mine: scope === "mine" })
    expect(mocks.rpc.mock.calls.filter(([name]) => name === "partial_period_diagnostics")).toHaveLength(1)
    expect(result.periodDiagnostics).toEqual({ status: "available", rows: [] })
  })
  it("omite la consulta cuando no hay saldos parciales", async () => {
    mocks.rpc.mockReset(); mocks.scope.mockResolvedValue("mine"); mocks.rpc.mockResolvedValue({ data: snapshot(false), error: null })
    await getBalancePageSnapshot(null, null, true)
    expect(mocks.rpc).toHaveBeenCalledTimes(1)
  })
  it("consulta si solo el cierre anterior es parcial", async () => {
    mocks.rpc.mockReset(); mocks.scope.mockResolvedValue("mine")
    const data = snapshot(false)
    data.monthly_closings.find((row) => row.label === "2026-08" && row.currency === "ars")!.partial = true
    mocks.rpc.mockImplementation(async (name: string) => name === "balance_page_snapshot" ? { data, error: null } : { data: [], error: null })
    await getBalancePageSnapshot(null, null, true)
    expect(mocks.rpc).toHaveBeenCalledWith("partial_balance_diagnostics", { p_year: 2026, p_month: 9, p_mine: true })
  })
  it("en enero consulta el cierre de diciembre con el año del snapshot", async () => {
    mocks.rpc.mockReset(); mocks.scope.mockResolvedValue("mine")
    const data = snapshot(false); data.reference_date = "2026-01-01"
    data.cumulative.find((row) => row.currency === "ars")!.carry_in_partial = true
    mocks.rpc.mockImplementation(async (name: string) => name === "balance_page_snapshot" ? { data, error: null } : { data: [], error: null })
    await getBalancePageSnapshot(null, null, true)
    expect(mocks.rpc).toHaveBeenCalledWith("partial_balance_diagnostics", { p_year: 2026, p_month: 1, p_mine: true })
  })
})
