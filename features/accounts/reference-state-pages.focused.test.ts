import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ all: vi.fn(), one: vi.fn(), accounts: vi.fn(), transactions: vi.fn() }))
vi.mock("@/features/accounts/actions", () => ({ getAccountsWithBalances: mocks.all, getAccountBalance: mocks.one, getAccounts: mocks.accounts, getAccountTransactions: mocks.transactions }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: async () => ({ role: "viewer" }) }))
vi.mock("@/features/settings/actions", () => ({
  getSetting: async () => "America/Argentina/Buenos_Aires",
  getPageSize: async () => 25,
  setPageSize: async () => ({ success: true }),
}))
vi.mock("@/features/market/actions", () => ({ getLatestExchangeRates: async () => ({ data: [] }) }))
vi.mock("@/features/accounts/ui", () => ({ AccountForm: () => null, AccountsList: () => null }))
vi.mock("@/components/layout/navigation", () => ({ Header: () => null }))
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("not found") }, useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
import CuentasPage from "@/app/(dashboard)/cuentas/page"
import CuentaDetailPage from "@/app/(dashboard)/cuentas/[id]/page"

const account = { id: "a", name: "Cuenta incierta", type: "bank", currency: "ARS", impacts_balance: true }

describe("account balance presentation", () => {
  it("labels an incomplete ARS subtotal and names the account with unknown balance", async () => {
    mocks.all.mockResolvedValue({ success: true, accounts: [account, { ...account, id: "b", name: "Cuenta conocida" }], balances: { b: 100 }, balanceKnown: { a: false, b: true } })
    const html = renderToStaticMarkup(await CuentasPage())
    expect(html).toContain("Parcial")
    expect(html).toContain("Cuenta incierta")
    expect(html).toContain("100,00")
  })
  it("shows unknown rather than an error or placeholder on account detail", async () => {
    mocks.accounts.mockResolvedValue({ data: [account] })
    mocks.one.mockResolvedValue({ success: false, balance: 0, balanceKnown: false })
    mocks.transactions.mockResolvedValue({ success: true, transactions: [], totalCount: 0, page: 1, pageSize: 25 })
    const html = renderToStaticMarkup(await CuentaDetailPage({ params: Promise.resolve({ id: "a" }), searchParams: Promise.resolve({}) }))
    expect(html).toContain("Saldo desconocido")
    expect(html).not.toContain("0,00")
  })
})
