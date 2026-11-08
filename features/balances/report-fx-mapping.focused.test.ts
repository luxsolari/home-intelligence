import { beforeEach, expect, it, vi } from "vitest"
const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: async () => "all" }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
import { getBalancePageSnapshot } from "@/lib/balance-page"

beforeEach(() => mocks.rpc.mockReset())
it("maps currency and category partial flags from snapshot into both reports", async () => {
  const currencies = ["ars", "usd_oficial", "usd_crypto"]
  const flags = { ars: false, usd_oficial: false, usd_crypto: false }
  const report = currencies.map(currency => ({ currency, partial: currency === "usd_crypto", income: 0, expenses: 0, transfers: 0, adjustment: 0, opening_adjustment: 0 }))
  mocks.rpc.mockResolvedValue({ error: null, data: {
    reference_date: "2026-11-07", undated_income_expense: flags, undated_transfer: flags,
    periods: ["current", "previous", "scheduled", "year"].flatMap(name => currencies.map(currency => ({ name, currency, income: 0, expense: 0, transfer: 0, balance: 0, non_savings_income: 0, non_savings_expense: 0, non_savings_balance: 0 }))),
    cumulative: currencies.map(currency => ({ currency, balance: 0, partial: false, carry_in: 0, carry_in_partial: false })),
    monthly_closings: Array.from({ length: 12 }, (_, i) => currencies.map(currency => ({ label: `2026-${String(i + 1).padStart(2, "0")}`, currency, balance: 0, partial: false, future: false }))).flat(),
    accounts: [], account_balances: {}, account_balance_known: {}, account_months: [], categories: [{ id: "cat" }],
    report_months: report.map(row => ({ ...row, month: "2026-01" })), report_years: report.map(row => ({ ...row, year: 2026 })),
    report_categories: report.map(row => ({ ...row, month: "2026-01", category_id: "cat", amount: row.partial ? null : 7 })),
    report_year_categories: report.map(row => ({ ...row, year: 2026, category_id: "cat", amount: row.partial ? null : 7 })),
  } })
  const result = await getBalancePageSnapshot(2026, 1)
  for (const item of [result.months[0], result.years[2]]) {
    expect(item.partial).toEqual({ ...flags, usd_crypto: true })
    expect(item.categoryPartial?.cat).toEqual({ ...flags, usd_crypto: true })
    expect(item.categoryTotals.cat).toEqual({ ars: 7, usd_oficial: 7, usd_crypto: 0 })
  }
})
