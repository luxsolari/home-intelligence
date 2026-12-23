import { afterEach, describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"

const mocks = vi.hoisted(() => ({ transactions: vi.fn(), timezone: vi.fn() }))
vi.mock("@/features/transactions/queries", () => ({ getTransactions: mocks.transactions, getLargeAmountThreshold: async () => 100 }))
vi.mock("@/features/transactions/categories", () => ({ getCategories: async () => [] }))
vi.mock("@/features/people/profiles", () => ({ getAllProfiles: async () => [], getCurrentProfile: async () => ({ role: "viewer" }) }))
vi.mock("@/features/accounts/actions", () => ({ getAccounts: async () => ({ data: [] }), getDayEndBalances: async () => ({ success: true, balances: {}, hasArs: false, hasUsd: false }) }))
vi.mock("@/features/market/actions", () => ({ getLatestExchangeRates: async () => ({ data: [] }) }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: async () => "all", getHouseholdTimezone: mocks.timezone }))
vi.mock("@/components/layout/navigation", () => ({ Header: () => null }))
vi.mock("@/features/transactions/ui/transactions-list", () => ({ TransactionsTable: () => null, TransactionsFilters: () => null }))
vi.mock("@/features/transactions/ui/transaction-form-button", () => ({ TransactionFormButton: () => null }))

import TransaccionesPage from "@/app/(dashboard)/transacciones/page"

describe("transaction list date scope", () => {
  afterEach(() => { vi.useRealTimers(); vi.clearAllMocks() })

  it("defaults to the household year and explicitly includes unassigned dates", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-31T15:30:00Z"))
    mocks.timezone.mockResolvedValue("Asia/Tokyo")
    mocks.transactions.mockResolvedValue([])
    await TransaccionesPage({ searchParams: Promise.resolve({}) })
    expect(mocks.transactions).toHaveBeenCalledWith(expect.objectContaining({ year: 2027, includeUndated: true }))
  })

  it("preserves the resolved household year when paging across a year boundary", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2026-12-31T15:30:00Z"))
    mocks.timezone.mockResolvedValue("Asia/Tokyo")
    mocks.transactions.mockResolvedValue(Array.from({ length: 51 }, (_, index) => ({ id: `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`, transaction_date: null, transaction_occurred_at: null })))
    const html = renderToStaticMarkup(await TransaccionesPage({ searchParams: Promise.resolve({}) }))
    expect(html).toContain("year=2027")
    expect(html).toContain("after=")
  })

  it("retains an explicit year and includes undated rows with a date range", async () => {
    mocks.timezone.mockResolvedValue("Asia/Tokyo")
    mocks.transactions.mockResolvedValue([])
    await TransaccionesPage({ searchParams: Promise.resolve({ year: "2023", dateFrom: "2023-01-03", dateTo: "2023-02-04" }) })
    expect(mocks.transactions).toHaveBeenCalledWith(expect.objectContaining({ year: 2023, dateFrom: "2023-01-03", dateTo: "2023-02-04", includeUndated: true }))
  })
})
