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
vi.mock("@/features/transactions/ui/transactions-list", () => ({ TransactionsTable: () => null, TransactionsFilters: () => null }))
vi.mock("@/features/transactions/ui/transaction-form-button", () => ({ TransactionFormButton: () => null }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

import TransaccionesPage from "@/app/(dashboard)/transacciones/page"

const emptyPage = { transactions: [], totalCount: 0, page: 1, pageSize: 25 }

describe("transaction list date scope", () => {
  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

  it("defaults to the household year and explicitly includes unassigned dates", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-31T15:30:00Z"))
    mocks.timezone.mockResolvedValue("Asia/Tokyo")
    mocks.transactions.mockResolvedValue(emptyPage)
    await TransaccionesPage({ searchParams: Promise.resolve({}) })
    expect(mocks.transactions).toHaveBeenCalledWith(expect.objectContaining({ year: 2027, includeUndated: true, page: 1, pageSize: 25 }))
  })

  it("preserves the resolved household year when paging across a year boundary", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-31T15:30:00Z"))
    mocks.timezone.mockResolvedValue("Asia/Tokyo")
    mocks.transactions.mockResolvedValue({
      transactions: [],
      totalCount: 51,
      page: 1,
      pageSize: 25,
    })
    const html = renderToStaticMarkup(await TransaccionesPage({ searchParams: Promise.resolve({}) }))
    expect(html).toContain("year=2027")
    expect(html).toContain("page=2")
    expect(html).not.toContain("after=")
  })

  it("retains an explicit year and includes undated rows with a date range", async () => {
    mocks.timezone.mockResolvedValue("Asia/Tokyo")
    mocks.transactions.mockResolvedValue(emptyPage)
    await TransaccionesPage({ searchParams: Promise.resolve({ year: "2023", dateFrom: "2023-01-03", dateTo: "2023-02-04" }) })
    expect(mocks.transactions).toHaveBeenCalledWith(expect.objectContaining({ year: 2023, dateFrom: "2023-01-03", dateTo: "2023-02-04", includeUndated: true }))
  })
})
