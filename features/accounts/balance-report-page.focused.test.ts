import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
const mocks = vi.hoisted(() => ({ snapshot: vi.fn() }))
vi.mock("@/lib/balance-page", () => ({ getBalancePageSnapshot: mocks.snapshot }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires", getDataScope: async () => "all" }))
vi.mock("@/components/layout/navigation", () => ({ Header: () => null }))
vi.mock("@/features/balances/ui", () => ({ MonthlyBalanceTable: (props: unknown) => createElement("pre", null, JSON.stringify(props)), AccountMonthlyBreakdown: () => null, AnnualBalanceTable: () => null, BalanceTabs: () => null, YearSelector: () => null }))
import BalancesPage from "@/app/(dashboard)/balances/page"
const zero = { ars: 0, usd_oficial: 0, usd_crypto: 0 }
describe("date-based balance reports", () => {
  it("passes authoritative closings and warns about off-page undated activity", async () => {
    mocks.snapshot.mockResolvedValue({ months: [], categories: [], accounts: [{ id: "a", name: "Cuenta", currency: "ARS" }], accountBalanceKnown: { a: false }, monthlyNets: {}, carryIn: zero, monthlyClosings: { "2026-01": { balance: { ...zero, ars: 70 }, partial: { ars: true, usd_oficial: false, usd_crypto: true }, future: false } }, undatedReportActivity: { ars: true, usd_oficial: false, usd_crypto: true } })
    const html = renderToStaticMarkup(await BalancesPage({ searchParams: Promise.resolve({ year: "2026" }) }))
    expect(html).toContain("&quot;monthlyClosings&quot;")
    expect(html).toContain("sin fecha")
    expect(html).toContain("ARS")
    expect(html).toContain("USD Crypto")
    expect(html).toContain("El desglose por cuenta puede estar incompleto")
    expect(html).toContain("Cuenta (ARS)")
  })
})
