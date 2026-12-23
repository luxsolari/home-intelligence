import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"

const mocks = vi.hoisted(() => ({ transactions: vi.fn(), accountTransactions: vi.fn(), dayBalances: vi.fn() }))
vi.mock("@/features/transactions/queries", () => ({ getTransactionsPage: mocks.transactions, getLargeAmountThreshold: async () => 100 }))
vi.mock("@/features/transactions/categories", () => ({ getCategories: async () => [] }))
vi.mock("@/features/people/profiles", () => ({ getAllProfiles: async () => [], getCurrentProfile: async () => ({ role: "viewer" }) }))
vi.mock("@/features/accounts/actions", () => ({
  getAccounts: async () => ({ data: [{ id: "account-1", name: "Cuenta", type: "bank", currency: "ARS", impacts_balance: true }] }),
  getAccountBalance: async () => ({ success: true, balance: 42 }),
  getAccountTransactions: mocks.accountTransactions,
  getDayEndBalances: mocks.dayBalances,
}))
vi.mock("@/features/market/actions", () => ({ getLatestExchangeRates: async () => ({ data: [] }) }))
vi.mock("@/features/settings/actions", () => ({
  getDataScope: async () => "all",
  getSetting: async () => null,
  getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires",
  getPageSize: async () => 25,
  setPageSize: async () => ({ success: true }),
}))
vi.mock("@/components/layout/navigation", () => ({ Header: () => null }))
vi.mock("@/features/transactions/ui/transactions-list", async () => { const React = await import("react"); return { TransactionsTable: ({ transactions }: { transactions: unknown[] }) => React.createElement("div", null, transactions.length ? "Filas" : "No hay transacciones registradas"), TransactionsFilters: () => null } })
vi.mock("@/features/transactions/ui/transaction-form-button", () => ({ TransactionFormButton: () => null }))
vi.mock("next/link", async () => { const React = await import("react"); return { default: (props: { href: string; children: React.ReactNode; className?: string; "aria-label"?: string; "aria-current"?: string }) => React.createElement("a", props, props.children) } })
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))

import TransaccionesPage from "@/app/(dashboard)/transacciones/page"
import CuentaDetailPage from "@/app/(dashboard)/cuentas/[id]/page"

const emptyPage = { transactions: [], totalCount: 0, page: 1, pageSize: 25 }

describe("movement pagination", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.transactions.mockResolvedValue(emptyPage)
    mocks.accountTransactions.mockResolvedValue({ success: true, transactions: [], totalCount: 0, page: 1, pageSize: 25 })
    mocks.dayBalances.mockResolvedValue({ success: true, balances: {}, hasArs: false, hasUsd: false })
  })

  it("renders numbered controls and a page-size selector above and below transactions", async () => {
    mocks.transactions.mockResolvedValue({ transactions: [{ id: "x", transaction_date: null }], totalCount: 51, page: 2, pageSize: 25 })
    const html = renderToStaticMarkup(await TransaccionesPage({ searchParams: Promise.resolve({ year: "2024", account: "abc", q: "café", page: "2" }) }))
    expect(html.match(/aria-label="Páginas de movimientos"/g)).toHaveLength(2)
    expect(html.match(/aria-label="Elementos por página"/g)).toHaveLength(2)
    expect(html).toContain("Mostrando 26–50 de 51 movimientos")
    expect(html).toContain("Página 2 de 3")
    expect(html).toContain('href="/transacciones?year=2024&amp;account=abc&amp;q=caf%C3%A9&amp;page=3"')
    expect(html).toContain('href="/transacciones?year=2024&amp;account=abc&amp;q=caf%C3%A9"')
    expect(html).not.toContain("Movimientos anteriores")
  })

  it("preserves repeated filters and page numbers in pagination links", async () => {
    mocks.transactions.mockResolvedValue({ transactions: [], totalCount: 75, page: 3, pageSize: 25 })
    const html = renderToStaticMarkup(await TransaccionesPage({ searchParams: Promise.resolve({ page: "3", tag: ["a", "b"] }) }))
    expect(html).toContain('href="/transacciones?tag=a&amp;tag=b&amp;year=2026&amp;page=2"')
    expect(html).toContain('href="/transacciones?tag=a&amp;tag=b&amp;year=2026"')
  })

  it("shows account movement pagination above and below the list", async () => {
    mocks.accountTransactions.mockResolvedValue({
      success: true,
      transactions: [{ id: "x", description: "Movimiento de prueba", transaction_type: "expense", transaction_date: "2026-09-09", amount_ars: 25, category: null }],
      totalCount: 40,
      page: 2,
      pageSize: 25,
    })
    const html = renderToStaticMarkup(await CuentaDetailPage({ params: Promise.resolve({ id: "account-1" }), searchParams: Promise.resolve({ page: "2", view: "all" }) }))
    expect(html.match(/aria-label="Páginas de movimientos"/g)).toHaveLength(2)
    expect(html).toContain("Mostrando 26–40 de 40 movimientos")
    expect(html).toContain('href="/cuentas/account-1?view=all"')
    expect(html).toContain("40 en total")
    expect(html).not.toContain("Movimientos anteriores")
  })

  it("requests daily balances only for dated rows", async () => {
    mocks.transactions.mockResolvedValue({ transactions: [{ id: "x", transaction_date: null }, { id: "y", transaction_date: "2026-09-09" }], totalCount: 2, page: 1, pageSize: 25 })
    await TransaccionesPage({ searchParams: Promise.resolve({}) })
    expect(mocks.dayBalances).toHaveBeenCalledWith({ dates: ["2026-09-09"], accountId: undefined })
  })

  it("shows an undated account movement without deriving a date from its timestamp", async () => {
    mocks.accountTransactions.mockResolvedValue({ success: true, transactions: [{ id: "x", description: "Sin fecha real", transaction_type: "expense", transaction_date: null, transaction_occurred_at: "2026-09-09T18:00:00Z", amount_ars: 25, category: null }], totalCount: 1, page: 1, pageSize: 25 })
    const html = renderToStaticMarkup(await CuentaDetailPage({ params: Promise.resolve({ id: "account-1" }), searchParams: Promise.resolve({}) }))
    expect(html).toContain("Sin fecha real")
    expect(html).toContain("Sin fecha")
    expect(html).not.toContain("09 sep")
  })

  it("does not mislabel a database failure as an invalid cursor", async () => {
    mocks.transactions.mockRejectedValue(new Error("database unavailable"))
    const html = renderToStaticMarkup(await TransaccionesPage({ searchParams: Promise.resolve({ year: "2024", page: "2" }) }))
    expect(html).toContain("No se pudieron cargar los movimientos")
    expect(html).not.toContain("cursor de movimientos no es válido")
  })

  it("does not mislabel an account query failure as an invalid cursor", async () => {
    mocks.accountTransactions.mockResolvedValue({ success: false, transactions: [], totalCount: 0, page: 1, pageSize: 25, error: "No se pudo identificar tu sesión" })
    const html = renderToStaticMarkup(await CuentaDetailPage({ params: Promise.resolve({ id: "account-1" }), searchParams: Promise.resolve({ page: "2" }) }))
    expect(html).toContain("No se pudieron cargar los movimientos")
    expect(html).not.toContain("cursor de movimientos no es válido")
  })
})
