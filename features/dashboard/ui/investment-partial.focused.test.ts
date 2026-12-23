import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ rpc: vi.fn() }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: async () => "mine", getSetting: async () => null, getSettingsMap: async () => ({}), getHouseholdTimezone: async () => "UTC", upsertSetting: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc, auth: { getUser: async () => ({ data: { user: { id: "user" } }, error: null }) } }) }))
vi.mock("@/components/layout/navigation", () => ({ Header: () => null }))
vi.mock("@/components/layout/app-effects", () => ({ DashboardRetryButton: () => null, AutoSyncOnOnLoad: () => null, AutoSyncOnLoad: () => null }))
vi.mock("@/features/dashboard/ui/transaction-panels", () => ({ RecentTransactions: () => null, TopTransactions: () => null }))
vi.mock("@/features/market/ui/price-panels", () => ({ CryptoPricesPanel: () => null }))
vi.mock("@/features/transactions/queries", () => ({ getTransactions: async () => [], getTopTransactionsByAmount: async () => [] }))
vi.mock("@/features/market/actions", () => ({ getDashboardMarketHistory: async () => ({ success: true, data: { exchangeRates: [], cryptoPrices: [], cryptoSparklines: {}, cryptoLatestTimestamp: null } }) }))
vi.mock("@/features/dashboard/attention", () => ({ getUpcomingMilestones: async () => ({ data: [] }) }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: async () => ({ role: "viewer" }) }))
vi.mock("@/features/market/dashboard-price-series", () => ({ DOLAR_CASA_TO_RATE_TYPE: {}, buildCryptoSparklineByCoin: () => ({}), buildExchangeSparklineByType: () => ({}), fetchLiveCryptoFallbackByIds: async () => [], fetchProviderCryptoSparklines: async () => ({}), fetchProviderExchangeSparklines: async () => ({}), getLatestCryptoSnapshot: () => ({ prices: [], latestTimestamp: null }) }))
import DashboardPage from "@/app/(dashboard)/page"
import { getBalancePageSnapshot } from "@/lib/balance-page"
import { TooltipProvider } from "@/components/ui/floating"

function payload() {
  const currencies = ["ars", "usd_oficial", "usd_crypto"]
  return {
    reference_date: "2026-11-07",
    periods: ["current", "previous", "scheduled", "year"].flatMap((name) => currencies.map((currency) => ({ name, currency, income: 0, expense: 0, transfer: 0, balance: 0, non_savings_income: 0, non_savings_expense: 0, non_savings_balance: 0 }))),
    cumulative: currencies.map((currency) => ({ currency, balance: 0, partial: false, carry_in: 0, carry_in_partial: false })),
    monthly_closings: Array.from({ length: 12 }, (_, i) => currencies.map((currency) => ({ label: `2026-${String(i + 1).padStart(2, "0")}`, currency, balance: 0, partial: false, future: false }))).flat(),
    first_transaction_date: null, undated_income_expense: { ars: false, usd_oficial: false, usd_crypto: false }, undated_transfer: { ars: false, usd_oficial: true, usd_crypto: false },
    accounts: [{ id: "investment", name: "Wallet", type: "investment", currency: "USD", impacts_balance: false }], account_balances: { investment: 0 }, account_balance_known: { investment: false }, account_months: [], categories: [], report_months: [], report_categories: [], report_years: [], report_year_categories: [],
    investment: { future_event_review: false, cash_ars: 0, cash_usd: 100, cash_ars_partial: false, cash_usd_partial: true, assets: [], duals: [], crypto_coins: [], crypto_symbols: [], market_quotes: [], exchange_rates: [{ rate_type: "usd_oficial", buy_rate: 1000, sell_rate: 1000, spread: 0 }, { rate_type: "usd_crypto", buy_rate: 1200, sell_rate: 1200, spread: 0 }] },
  }
}

describe("dashboard investment completeness", () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-11-07T15:00:00Z")); mocks.rpc.mockReset() })
  it("hides contaminated net worth and asks for manual review", async () => {
    try {
      const data = payload()
      Object.assign(data.investment, { future_event_review: true, cash_usd: 98765 })
      mocks.rpc.mockResolvedValue({ data, error: null })
      const html = renderToStaticMarkup(createElement(TooltipProvider, null, await DashboardPage()))
      expect(html).toMatch(/revisión manual/i)
      expect(html).not.toContain("98.765")
      expect(html).not.toContain("subtotal conocido")
    } finally { vi.useRealTimers() }
  })
  it("renders investment and net worth as partial with the known USD subtotal", async () => {
    mocks.rpc.mockResolvedValue({ data: payload(), error: null })
    try {
      const html = renderToStaticMarkup(createElement(TooltipProvider, null, await DashboardPage()))
      expect(html).toContain("100,00")
      expect(html).toContain("Patrimonio neto y carteras / activos parciales: efectivo de inversiones USD")
      expect(html).toContain("subtotal conocido")
    } finally { vi.useRealTimers() }
  })
  it("reports only the affected investment currency and omits the warning when complete", async () => {
    try {
      const data = payload()
      data.investment.cash_ars_partial = true
      data.investment.cash_usd_partial = false
      mocks.rpc.mockResolvedValue({ data, error: null })
      const partial = renderToStaticMarkup(createElement(TooltipProvider, null, await DashboardPage()))
      expect(partial).toContain("efectivo de inversiones ARS tiene")
      expect(partial).not.toContain("efectivo de inversiones ARS y USD")
      data.investment.cash_ars_partial = false
      const complete = renderToStaticMarkup(createElement(TooltipProvider, null, await DashboardPage()))
      expect(complete).not.toContain("Patrimonio neto y carteras / activos parciales")
    } finally { vi.useRealTimers() }
  })
  it("shows a USD reference in current balance but not as annual operations", async () => {
    try {
      const data = payload()
      data.investment.cash_usd = 0
      data.investment.cash_usd_partial = false
      data.undated_transfer.usd_oficial = false
      Object.assign(data.accounts[0], { type: "bank", impacts_balance: true })
      data.account_balances.investment = 100
      data.account_balance_known.investment = true
      const usd = data.cumulative.find((row) => row.currency === "usd_oficial")!
      usd.balance = 100
      data.cumulative.find((row) => row.currency === "usd_crypto")!.partial = true
      mocks.rpc.mockResolvedValue({ data, error: null })
      const html = renderToStaticMarkup(createElement(TooltipProvider, null, await DashboardPage()))
      expect(html).toContain("Saldo Actual")
      expect(html).toContain("100,00")
      const annual = html.split("Balance Anual 2026")[1].split('id="resumen-cuentas"')[0]
      expect(annual).toContain("USD Oficial")
      expect(annual).toContain("USD Crypto")
      expect(annual).not.toContain("100,00")
      expect(annual.match(/0,00/g)?.length).toBeGreaterThanOrEqual(9)
    } finally { vi.useRealTimers() }
  })
  it("fails closed when either investment cash completeness flag is absent", async () => {
    try {
      for (const key of ["cash_ars_partial", "cash_usd_partial"] as const) {
        const data = payload()
        delete (data.investment as Partial<typeof data.investment>)[key]
        mocks.rpc.mockResolvedValue({ data, error: null })
        await expect(getBalancePageSnapshot(2026, 11, true)).rejects.toThrow()
        const html = renderToStaticMarkup(createElement(TooltipProvider, null, await DashboardPage()))
        expect(html).toContain("No pudimos cargar el resumen")
        expect(html).not.toContain("Patrimonio neto estimado")
      }
    } finally { vi.useRealTimers() }
  })
})
