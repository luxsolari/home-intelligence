import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import * as projectionRules from "@/features/projections/rules"
import * as dateUtils from "@/lib/date-utils"
const calls = vi.hoisted(() => ({ snapshot: vi.fn(), top: vi.fn(), userTimezone: "America/Argentina/Buenos_Aires" }))
const money = { ars: 0, usd_oficial: 0, usd_crypto: 0 }
const total = { income: { ...money, ars: 500 }, expense: money, transfer: money, transfer_deducting: money, transfer_deducting_non_savings: money, balance: money }
const snapshot = { periods: { current: total, previous: total, scheduled: total, year: total }, balance: { ...money, ars: 100 }, balancePartial: { ars: true, usd_oficial: false, usd_crypto: true }, carryIn: { ...money, ars: 77 }, carryInPartial: { ars: true, usd_oficial: false, usd_crypto: false }, monthlyClosings: { "2026-10": { balance: { ...money, ars: 77 }, partial: { ars: true, usd_oficial: false, usd_crypto: false }, future: false } }, firstTransactionDate: null, undatedReportActivity: { ars: true, usd_oficial: false, usd_crypto: true }, accounts: [{ id: "a", name: "Desconocida", currency: "ARS", type: "bank", impacts_balance: true }, { id: "b", name: "Conocida", currency: "ARS", type: "bank", impacts_balance: true }], accountBalances: { a: 0, b: 100 }, accountBalanceKnown: { a: false, b: true }, investment: { total: { cash_ars: 0, value_ars: 0, cash_usd: 0, value_usd: 0, unpriced_asset_count: 0 }, rates: { crypto: 100 }, exchangeRates: [] } }
vi.mock("@/lib/balance-page", () => ({ getBalancePageSnapshot: (...args: unknown[]) => { calls.snapshot(...args); return Promise.resolve(snapshot) } }))
vi.mock("@/components/layout/navigation", () => ({ Header: () => null }))
vi.mock("@/components/layout/app-effects", () => ({ DashboardRetryButton: () => null, AutoSyncOnLoad: () => null }))
vi.mock("@/features/dashboard/ui/overview-widgets", () => ({ KPICards: (props: unknown) => createElement("pre", null, JSON.stringify(props)), BalanceSummary: (props: unknown) => createElement("pre", null, JSON.stringify(props)), UpcomingMilestones: () => null, AccountsSummaryWidget: (props: unknown) => createElement("pre", null, JSON.stringify(props)) }))
vi.mock("@/features/dashboard/ui/financial-cards", () => ({ NetWorthCard: (props: unknown) => createElement("pre", null, JSON.stringify(props)), ExchangeRatesPanel: () => null }))
vi.mock("@/features/dashboard/ui/transaction-panels", () => ({ RecentTransactions: () => null, TopTransactions: () => null }))
vi.mock("@/features/market/ui/price-panels", () => ({ CryptoPricesPanel: () => null }))
vi.mock("@/features/transactions/queries", () => ({ getTransactions: async () => [], getTopTransactionsByAmount: async (...args: unknown[]) => { calls.top(...args); return [] } }))
vi.mock("@/features/market/actions", () => ({ getDashboardMarketHistory: async () => ({ success: true, data: { exchangeRates: [], cryptoPrices: [], cryptoSparklines: {}, cryptoLatestTimestamp: null } }) }))
vi.mock("@/features/dashboard/attention", () => ({ getUpcomingMilestones: async () => ({ data: [] }) }))
vi.mock("@/features/settings/actions", () => ({ getSetting: async (key: string) => key === "user_timezone" ? calls.userTimezone : null, getSettingsMap: async () => ({ user_timezone: calls.userTimezone }), getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires" }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: async () => ({ role: "viewer" }) }))
vi.mock("@/features/market/dashboard-price-series", () => ({ DOLAR_CASA_TO_RATE_TYPE: {}, buildCryptoSparklineByCoin: () => ({}), buildExchangeSparklineByType: () => ({}), fetchLiveCryptoFallbackByIds: async () => [], fetchProviderCryptoSparklines: async () => ({}), fetchProviderExchangeSparklines: async () => ({}), getLatestCryptoSnapshot: () => ({ prices: [], latestTimestamp: null }) }))
import DashboardPage from "@/app/(dashboard)/page"

describe("dashboard authoritative balances", () => {
  it("labels affected period currency subtotals and hides no known amounts", async () => {
    Object.assign(snapshot, { referenceDate: "2026-11-07", periodDiagnostics: { status: "unavailable" } })
    Object.assign(snapshot.periods, { current: { ...total, partial: { ...money, ars: true, usd_oficial: false, usd_crypto: false } }, year: { ...total, partial: { ...money, ars: false, usd_oficial: true, usd_crypto: false } } })
    try {
      const html = renderToStaticMarkup(await DashboardPage())
      expect(html).toContain("Mes actual parcial: ARS")
      expect(html).toContain("Año parcial: USD Oficial")
      expect(html).toContain("subtotal conocido")
    } finally { Object.assign(snapshot.periods, { current: total, year: total }) }
  })
  it("uses the household date for reports and projections across a user-zone year boundary", async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date("2028-04-01T01:00:00Z"))
    calls.userTimezone = "Asia/Tokyo"
    Object.assign(snapshot, { referenceDate: "2026-12-31" })
    const projection = vi.spyOn(projectionRules, "resolveIncomeProjectedValue")
    const formatTimestamp = vi.spyOn(dateUtils, "formatDateTimeInTZ")
    Object.assign(snapshot.investment, { exchangeRates: [{ rate_type: "usd_crypto", buy_rate: 100, sell_rate: 100, spread: 0, created_at: "2027-01-01T01:00:00Z" }] })
    Object.assign(snapshot.monthlyClosings, { "2026-11": { balance: { ...money, ars: 42 }, partial: { ars: false, usd_oficial: false, usd_crypto: false }, future: false } })
    try {
      const html = renderToStaticMarkup(await DashboardPage())
      expect(calls.snapshot).toHaveBeenLastCalledWith(null, null, true)
      expect(calls.top).toHaveBeenLastCalledWith({ limit: 5, month: 12, year: 2026 })
      expect(projection).toHaveBeenLastCalledWith("prorated_current", 500, 500, 31, 31, "normal")
      expect(formatTimestamp).toHaveBeenCalledWith("2027-01-01T01:00:00Z", "Asia/Tokyo")
      expect(html).toContain("&quot;prevMonthLabel&quot;:&quot;noviembre 2026&quot;")
      expect(html).toContain("&quot;prevMonthClosingARS&quot;:42")
      expect(html).toContain("&quot;year&quot;:2026")
    } finally {
      projection.mockRestore()
      formatTimestamp.mockRestore()
      Object.assign(snapshot.investment, { exchangeRates: [] })
      calls.userTimezone = "America/Argentina/Buenos_Aires"
      vi.useRealTimers()
    }
  })
  it("uses the prior closing and excludes unknown account placeholders from net worth", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-07T15:00:00Z")); Object.assign(snapshot, { referenceDate: "2026-11-07" })
    try {
      const html = renderToStaticMarkup(await DashboardPage())
      expect(html).toContain("&quot;prevMonthClosingARS&quot;:77")
      expect(html).toContain("&quot;previousClosingPartial&quot;:true")
      expect(html).toContain("&quot;liquidPartial&quot;:{&quot;ars&quot;:true,&quot;usd&quot;:false}")
      expect(html).toContain("Saldo desconocido")
      expect(html).toContain("movimientos sin fecha")
      expect(html).toContain("USD Crypto")
    } finally { vi.useRealTimers() }
  })
  it("uses the direct year carry-in for December when the current month is January", async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2027-01-07T15:00:00Z")); Object.assign(snapshot, { referenceDate: "2027-01-07" })
    try {
      const html = renderToStaticMarkup(await DashboardPage())
      expect(html).toContain("&quot;prevMonthLabel&quot;:&quot;diciembre 2026&quot;")
      expect(html).toContain("&quot;prevMonthClosingARS&quot;:77")
      expect(html).toContain("&quot;previousClosingPartial&quot;:true")
    } finally { vi.useRealTimers() }
  })
})
