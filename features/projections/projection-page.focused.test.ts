import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"

const mocks = vi.hoisted(() => ({ projected: vi.fn() }))
vi.mock("@/features/projections/actions", () => ({ getProjectedTransactions: mocks.projected }))
vi.mock("@/features/transactions/categories", () => ({ getCategories: async () => [] }))
vi.mock("@/features/accounts/actions", () => ({ getAccounts: async () => ({ data: [] }) }))
vi.mock("@/features/market/actions", () => ({ getLatestExchangeRates: async () => ({ data: [] }) }))
vi.mock("@/features/settings/actions", () => ({
  getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires",
  getPageSize: async () => 25,
  setPageSize: async () => ({ success: true }),
}))
vi.mock("@/components/layout/navigation", () => ({ Header: () => null }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock("next/link", async () => {
  const React = await import("react")
  return { default: (props: { href: string; children: React.ReactNode; "aria-label"?: string; "aria-current"?: string }) => React.createElement("a", props, props.children) }
})
vi.mock("@/features/projections/ui/projection-screen", async () => {
  const React = await import("react")
  return {
    ProjectedMonthSelector: ({ month, year }: { month: number; year: number }) => React.createElement("span", null, `${month}/${year}`),
    ProjectedTransactionFormButton: () => null,
    ProjectedTransactionsTable: ({ transactions }: { transactions: Array<{ id: string }> }) =>
      React.createElement("div", { "data-rows": transactions.map((transaction) => transaction.id).join(",") }),
  }
})

import ProyeccionesPage from "@/app/(dashboard)/proyecciones/page"

describe("projection page paging", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.projected.mockResolvedValue({
      success: true,
      transactions: [{ id: "row-a" }, { id: "row-b" }],
      summary: Array.from({ length: 51 }, (_, index) => ({ id: `summary-${index}`, transaction_type: "expense", amount_ars: 1 })),
      totalCount: 51,
      page: 2,
      pageSize: 25,
    })
  })

  it("renders only the requested page and preserves the month in page links", async () => {
    const html = renderToStaticMarkup(await ProyeccionesPage({ searchParams: Promise.resolve({ month: "2", year: "2027", page: "2" }) }))
    expect(mocks.projected).toHaveBeenCalledWith(2, 2027, 2, 25)
    expect(html).toContain('data-rows="row-a,row-b"')
    expect(html.match(/aria-label="Páginas de proyecciones"/g)).toHaveLength(2)
    expect(html).toContain("51 proyecciones")
    expect(html).toContain("Mostrando 26–50 de 51 proyecciones")
    expect(html).toContain("Página 2 de 3")
    expect(html).toContain('href="/proyecciones?month=2&amp;year=2027"')
    expect(html).toContain('href="/proyecciones?month=2&amp;year=2027&amp;page=3"')
  })

  it("shows an error instead of a false empty state when the page read fails", async () => {
    mocks.projected.mockResolvedValue({ success: false, transactions: [], summary: [], totalCount: 0, page: 1, pageSize: 25, error: "No se pudieron cargar las proyecciones" })
    const html = renderToStaticMarkup(await ProyeccionesPage({ searchParams: Promise.resolve({ month: "2", year: "2027" }) }))
    expect(html).toContain("No se pudieron cargar las proyecciones")
    expect(html).not.toContain("Página 1 de")
  })
})
