import { afterEach, describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"

const mocks = vi.hoisted(() => ({ transactions: vi.fn(), timezone: vi.fn() }))
vi.mock("@/features/transactions/queries", () => ({ getTransactionsPage: mocks.transactions, getLargeAmountThreshold: async () => 100 }))
vi.mock("@/features/transactions/categories", () => ({ getCategories: async () => [] }))
vi.mock("@/features/people/profiles", () => ({ getAllProfiles: async () => [], getCurrentProfile: async () => ({ role: "viewer" }) }))
vi.mock("@/features/accounts/actions", () => ({ getAccounts: async () => ({ data: [] }), getDayEndBalances: async () => ({ success: true, balances: {}, hasArs: false, hasUsd: false }) }))
vi.mock("@/features/market/actions", () => ({ getLatestExchangeRates: async () => ({ data: [] }) }))
vi.mock("@/features/settings/actions", () => ({
  getDataScope: async () => "all",
  getHouseholdTimezone: mocks.timezone,
  getPageSize: async () => 25,
  setPageSize: async () => ({ success: true }),
}))
vi.mock("@/components/layout/navigation", () => ({ Header: () => null }))
vi.mock("@/features/transactions/ui/transactions-list", async () => {
  const React = await import("react")
  return { TransactionsTable: () => null, TransactionsFilters: ({ householdYear }: { householdYear: number }) => React.createElement("span", { "data-household-year": householdYear }) }
})
vi.mock("@/features/transactions/ui/transaction-form-button", () => ({ TransactionFormButton: () => null }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

import TransaccionesPage from "@/app/(dashboard)/transacciones/page"

describe("transaction page household year", () => {
  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

  it.each([{}, { year: "2025" }])("passes the household year independently of the query year: %o", async (params) => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-31T15:30:00Z"))
    mocks.timezone.mockResolvedValue("Asia/Tokyo")
    mocks.transactions.mockResolvedValue({ transactions: [], totalCount: 0, page: 1, pageSize: 25 })
    const html = renderToStaticMarkup(await TransaccionesPage({ searchParams: Promise.resolve(params) }))
    expect(html).toContain('data-household-year="2027"')
    expect(mocks.transactions).toHaveBeenCalledWith(expect.objectContaining({ year: params.year ? 2025 : 2027, includeUndated: true, page: 1, pageSize: 25 }))
  })
})
