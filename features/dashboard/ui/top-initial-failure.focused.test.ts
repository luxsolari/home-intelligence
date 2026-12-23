import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const calls = vi.hoisted(() => ({ top: vi.fn(), snapshot: vi.fn() }))
const money = { ars: 0, usd_oficial: 0, usd_crypto: 0 }
const total = { income: { ...money, ars: 500 }, expense: money, transfer: money, transfer_deducting: money, transfer_deducting_non_savings: money, balance: money }
const snapshot = { referenceDate: "2026-11-07", periods: { current: total, previous: total, scheduled: total, year: total }, balance: money, balancePartial: money, carryIn: money, carryInPartial: money, monthlyClosings: {}, firstTransactionDate: null, undatedReportActivity: {}, accounts: [], accountBalances: {}, accountBalanceKnown: {}, investment: { total: { cash_ars: 0, value_ars: 0, cash_usd: 0, value_usd: 0, unpriced_asset_count: 0 }, rates: { crypto: 100 }, exchangeRates: [], cashPartial: { ars: false, usd: false } } }
vi.mock("@/lib/balance-page", () => ({ getBalancePageSnapshot: (...args: unknown[]) => calls.snapshot(...args) }))
vi.mock("@/components/layout/navigation", () => ({ Header: () => null }))
vi.mock("@/components/layout/app-effects", () => ({ DashboardRetryButton: () => null, AutoSyncOnLoad: () => null }))
vi.mock("@/features/dashboard/ui/overview-widgets", () => ({ KPICards: () => createElement("div", null, "Indicadores financieros"), BalanceSummary: () => null, UpcomingMilestones: () => null, AccountsSummaryWidget: () => null }))
vi.mock("@/features/dashboard/ui/financial-cards", () => ({ NetWorthCard: () => null, ExchangeRatesPanel: () => null }))
vi.mock("@/features/market/ui/price-panels", () => ({ CryptoPricesPanel: () => null }))
vi.mock("@/components/providers/preferences", () => ({ useTimezone: () => "America/Argentina/Buenos_Aires", useTimeFormat: () => "24h" }))
vi.mock("@/features/transactions/ui/transaction-details-modal", () => ({ TransactionDetailsModal: () => null }))
vi.mock("@/features/transactions/queries", () => ({ getTransactions: async () => [], getTopTransactionsByAmount: (...args: unknown[]) => calls.top(...args) }))
vi.mock("@/features/market/actions", () => ({ getDashboardMarketHistory: async () => ({ success: true, data: { exchangeRates: [], cryptoPrices: [], cryptoSparklines: {}, cryptoLatestTimestamp: null } }) }))
vi.mock("@/features/dashboard/attention", () => ({ getUpcomingMilestones: async () => ({ data: [] }) }))
vi.mock("@/features/settings/actions", () => ({ getSetting: async () => null, getSettingsMap: async () => ({}), getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires" }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: async () => ({ role: "viewer" }) }))
vi.mock("@/features/market/dashboard-price-series", () => ({ DOLAR_CASA_TO_RATE_TYPE: {}, buildCryptoSparklineByCoin: () => ({}), buildExchangeSparklineByType: () => ({}), fetchLiveCryptoFallbackByIds: async () => [], fetchProviderCryptoSparklines: async () => ({}), fetchProviderExchangeSparklines: async () => ({}), getLatestCryptoSnapshot: () => ({ prices: [], latestTimestamp: null }) }))
import DashboardPage from "@/app/(dashboard)/page"

describe("dashboard initial top transactions", () => {
  beforeEach(() => { calls.snapshot.mockReset().mockResolvedValue(snapshot); calls.top.mockReset().mockResolvedValue([]) })
  it("keeps a valid empty top result distinct from failure", async () => {
    const html = renderToStaticMarkup(await DashboardPage())
    expect(html).toContain("No hay transacciones para mostrar")
    expect(html).not.toContain("No se pudieron cargar las transacciones")
  })
  it("fails closed for an ordinary balance snapshot failure", async () => {
    calls.snapshot.mockRejectedValue(new Error("balance unavailable"))
    const html = renderToStaticMarkup(await DashboardPage())
    expect(html).toContain("No pudimos cargar el resumen")
    expect(html).toContain("Faltan datos necesarios")
    expect(html).not.toContain("Indicadores financieros")
    expect(calls.top).not.toHaveBeenCalled()
  })
  it("fails closed when the balance or investment snapshot rejects", async () => {
    calls.snapshot.mockRejectedValue(new Error("inversiones requieren revisión manual"))
    const html = renderToStaticMarkup(await DashboardPage())
    expect(html).toContain("No pudimos cargar el resumen")
    expect(html).toContain("requiere revisión manual")
    expect(html).not.toContain("Indicadores financieros")
    expect(calls.top).not.toHaveBeenCalled()
  })
  it("renders the financial dashboard and an error, not an empty result, when the top query rejects", async () => {
    calls.top.mockRejectedValue(new Error("controlled top query failure"))
    const html = renderToStaticMarkup(await DashboardPage())
    expect(calls.top).toHaveBeenCalledWith({ limit: 5, month: 11, year: 2026 })
    expect(html).toContain("Indicadores financieros")
    expect(html).toContain("Top 5 Transacciones")
    expect(html).toContain("No se pudieron cargar las transacciones")
    expect(html).not.toContain("No hay transacciones para mostrar")
    expect(html).not.toContain("No pudimos cargar el resumen")
  })
})
