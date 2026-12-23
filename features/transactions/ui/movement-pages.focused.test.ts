import { beforeEach, describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"

const mocks = vi.hoisted(() => ({ transactions: vi.fn(), accountTransactions: vi.fn(), dayBalances: vi.fn() }))
vi.mock("@/features/transactions/queries", () => ({ getTransactions: mocks.transactions, getLargeAmountThreshold: async () => 100 }))
vi.mock("@/features/transactions/categories", () => ({ getCategories: async () => [] }))
vi.mock("@/features/people/profiles", () => ({ getAllProfiles: async () => [], getCurrentProfile: async () => ({ role: "viewer" }) }))
vi.mock("@/features/accounts/actions", () => ({
  getAccounts: async () => ({ data: [{ id: "account-1", name: "Cuenta", type: "bank", currency: "ARS", impacts_balance: true }] }),
  getAccountBalance: async () => ({ success: true, balance: 42 }),
  getAccountTransactions: mocks.accountTransactions,
  getDayEndBalances: mocks.dayBalances,
}))
vi.mock("@/features/market/actions", () => ({ getLatestExchangeRates: async () => ({ data: [] }) }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: async () => "all", getSetting: async () => null, getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires" }))
vi.mock("@/components/layout/navigation", () => ({ Header: () => null }))
vi.mock("@/features/transactions/ui/transactions-list", async () => { const React = await import("react"); return { TransactionsTable: ({ transactions }: { transactions: unknown[] }) => React.createElement("div", null, transactions.length ? "Filas" : "No hay transacciones registradas"), TransactionsFilters: () => null } })
vi.mock("@/features/transactions/ui/transaction-form-button", () => ({ TransactionFormButton: () => null }))
vi.mock("next/link", async () => { const React = await import("react"); return { default: (props: { href: string; children: React.ReactNode; className?: string }) => React.createElement("a", props, props.children) } })

import TransaccionesPage from "@/app/(dashboard)/transacciones/page"
import CuentaDetailPage from "@/app/(dashboard)/cuentas/[id]/page"

describe("movement pages", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.transactions.mockRejectedValue(new Error("El cursor de movimientos no es válido"))
    mocks.accountTransactions.mockResolvedValue({ success: false, transactions: [], error: "El cursor de movimientos no es válido" })
    mocks.dayBalances.mockResolvedValue({ success: true, balances: {}, hasArs: false, hasUsd: false })
  })

  it("offers a filter-preserving reset for an invalid transaction cursor", async () => {
    const html = renderToStaticMarkup(await TransaccionesPage({ searchParams: Promise.resolve({ year: "2024", account: "abc", q: "café", after: "invalid" }) }))
    expect(html).toContain('href="/transacciones?year=2024&amp;account=abc&amp;q=caf%C3%A9"')
    expect(html).toContain("cursor")
    expect(html).not.toContain("No hay transacciones registradas")
  })

  it("preserves repeated filters when resetting an invalid transaction cursor", async () => {
    const html = renderToStaticMarkup(await TransaccionesPage({ searchParams: Promise.resolve({ after: "invalid", tag: ["a", "b"] }) }))
    expect(html).toContain('href="/transacciones?tag=a&amp;tag=b"')
  })

  it("offers an account cursor reset without discarding other query parameters", async () => {
    const html = renderToStaticMarkup(await CuentaDetailPage({ params: Promise.resolve({ id: "account-1" }), searchParams: Promise.resolve({ after: "invalid", view: "all" }) }))
    expect(html).toContain('href="/cuentas/account-1?view=all"')
    expect(html).toContain("cursor")
  })

  it("requests daily balances only for dated rows", async () => {
    mocks.transactions.mockResolvedValue([{ id: "x", transaction_date: null }, { id: "y", transaction_date: "2026-09-09" }])
    await TransaccionesPage({ searchParams: Promise.resolve({}) })
    expect(mocks.dayBalances).toHaveBeenCalledWith({ dates: ["2026-09-09"], accountId: undefined })
  })

  it("shows an undated account movement without deriving a date from its timestamp", async () => {
    mocks.accountTransactions.mockResolvedValue({ success: true, transactions: [{ id: "x", description: "Sin fecha real", transaction_type: "expense", transaction_date: null, transaction_occurred_at: "2026-09-09T18:00:00Z", amount_ars: 25, category: null }] })
    const html = renderToStaticMarkup(await CuentaDetailPage({ params: Promise.resolve({ id: "account-1" }), searchParams: Promise.resolve({}) }))
    expect(html).toContain("Sin fecha real")
    expect(html).toContain("Sin fecha")
    expect(html).not.toContain("09 sep")
  })

  it("does not mislabel a database failure as an invalid cursor", async () => {
    mocks.transactions.mockRejectedValue(new Error("database unavailable"))
    const html = renderToStaticMarkup(await TransaccionesPage({ searchParams: Promise.resolve({ year: "2024", after: "invalid" }) }))
    expect(html).toContain("No se pudieron cargar los movimientos")
    expect(html).not.toContain("cursor de movimientos no es válido")
  })

  it("does not mislabel an account query failure as an invalid cursor", async () => {
    mocks.accountTransactions.mockResolvedValue({ success: false, transactions: [], error: "No se pudo identificar tu sesión" })
    const html = renderToStaticMarkup(await CuentaDetailPage({ params: Promise.resolve({ id: "account-1" }), searchParams: Promise.resolve({ after: "invalid" }) }))
    expect(html).toContain("No se pudieron cargar los movimientos")
    expect(html).not.toContain("cursor de movimientos no es válido")
  })
})
