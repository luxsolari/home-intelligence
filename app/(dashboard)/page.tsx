import { Header } from "@/components/layout/header"
import { Card } from "@/components/ui/card"
import { DashboardRetryButton } from "@/components/dashboard/dashboard-retry-button"
import { KPICards } from "@/components/dashboard/kpi-cards"
import { ExchangeRatesPanel } from "@/components/dashboard/exchange-rates-panel"
import { RecentTransactions } from "@/components/dashboard/recent-transactions"
import { TopTransactions } from "@/components/dashboard/top-transactions"
import { BalanceSummary } from "@/components/dashboard/balance-summary"
import { UpcomingMilestones } from "@/components/dashboard/upcoming-milestones"
import { AccountsSummaryWidget } from "@/components/dashboard/accounts-summary-widget"
import { NetWorthCard } from "@/components/dashboard/net-worth-card"
import { CryptoPricesPanel } from "@/components/cotizaciones/crypto-prices-panel"
import { AutoSyncOnLoad } from "@/components/sync/auto-sync-on-load"
import { isDemoMode } from "@/lib/demo"
import { getTopTransactionsByAmount, getTransactions, getMonthlyTotals, getYearlyTotals, getCumulativeBalance } from "@/lib/actions/transactions"
import { getExchangeRateHistory, getLatestExchangeRates } from "@/lib/actions/exchange-rates"
import { getCryptoPriceHistory } from "@/lib/actions/crypto-prices"
import { getInvestmentOverview } from "@/lib/actions/investments"
import { getUpcomingMilestones } from "@/lib/actions/upcoming-milestones"
import { getAccountsWithBalances } from "@/lib/actions/accounts"
import { getSetting } from "@/lib/actions/settings"
import { calculateLiquidNetWorthFromAccounts, calculateNetWorthUsd } from "@/lib/net-worth-utils"
import {
  calculateExpenseRate,
  calculateMonthOverMonthChange,
  calculateSavingsRate,
  isProjectionDegenerate,
  resolveExpenseProjectedValue,
  resolveExpenseProjectedValueWithFloor,
  resolveIncomeProjectedValue,
  resolveProjectionModel,
  resolveProjectionSensitivity,
} from "@/lib/projections"
import {
  DEFAULT_TIMEZONE,
  formatDateTimeInTZ,
  getDateOnlyInTZ,
  parseDateOnly,
} from "@/lib/date-utils"
import type { CryptoPrice, ExchangeRate } from "@/lib/types"

const CRYPTO_COLORS: Record<string, string> = {
  bitcoin: "#F7931A",
  ethereum: "#627EEA",
  solana: "#9945FF",
  ripple: "#23292F",
  cardano: "#0033AD",
  polkadot: "#E6007A",
  chainlink: "#2A5ADA",
  "avalanche-2": "#E84142",
  "matic-network": "#8247E5",
  "the-open-network": "#0098EA",
}

const DOLAR_CASA_TO_RATE_TYPE: Record<string, ExchangeRate["rate_type"]> = {
  oficial: "usd_oficial",
  cripto: "usd_crypto",
  tarjeta: "usd_tarjeta",
  bolsa: "usd_mep",
}

type DolarApiHistoricalRate = {
  venta: number
}

type ArgentinaDatosRate = {
  venta: number
}

type CoinMarketChartResponse = {
  prices: Array<[number, number]>
}

type CoinGeckoSimplePriceResponse = {
  [coinId: string]: {
    usd: number
    ars: number
    usd_market_cap: number
    usd_24h_change: number
    ars_24h_change: number
  }
}

async function fetchLiveCryptoFallbackByIds(coinIds: string[]): Promise<CryptoPrice[]> {
  if (coinIds.length === 0) return []

  try {
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${coinIds.join(",")}&vs_currencies=usd,ars&include_24hr_change=true&include_market_cap=true`
    const res = await fetch(url, {
      next: { revalidate: 120 },
      headers: { Accept: "application/json" },
    })
    if (!res.ok) return []

    const data = (await res.json()) as CoinGeckoSimplePriceResponse
    const nowIso = new Date().toISOString()

    return Object.entries(data).map(([coinId, values]) => ({
      id: `live-${coinId}`,
      coin_id: coinId,
      symbol: coinId.toUpperCase(),
      name: coinId,
      price_usd: values.usd,
      price_ars: values.ars,
      market_cap_usd: values.usd_market_cap,
      change_24h_usd: values.usd_24h_change,
      change_24h_ars: values.ars_24h_change,
      recorded_at: nowIso.slice(0, 10),
      created_at: nowIso,
      updated_at: nowIso,
      sync_run_id: null,
    }))
  } catch {
    return []
  }
}

async function fetchArgentinaDatosSparkline(casa: string): Promise<number[]> {
  try {
    const res = await fetch(`https://api.argentinadatos.com/v1/cotizaciones/dolares/${casa}`, {
      next: { revalidate: 300 },
    })
    if (!res.ok) return []
    const payload = (await res.json()) as ArgentinaDatosRate[]
    if (!Array.isArray(payload)) return []
    return payload
      .slice(-30)
      .map((row) => row.venta)
      .filter((v): v is number => typeof v === "number")
  } catch {
    return []
  }
}

async function fetchProviderExchangeSparklines() {
  const entries = await Promise.all(
    Object.entries(DOLAR_CASA_TO_RATE_TYPE).map(async ([casa, rateType]) => {
      try {
        const res = await fetch(`https://dolarapi.com/v1/dolares/${casa}?days=30`, {
          next: { revalidate: 300 },
        })
        if (res.ok) {
          const payload = (await res.json()) as DolarApiHistoricalRate[] | DolarApiHistoricalRate
          if (Array.isArray(payload)) {
            const values = payload
              .map((point) => point.venta)
              .filter((value): value is number => typeof value === "number")
              .slice(-30)
            if (values.length > 1) return [rateType, values] as const
          }
        }
      } catch {
        // fall through to argentinadatos
      }

      // Fallback: argentinadatos.com has reliable 30-day daily history
      const fallback = await fetchArgentinaDatosSparkline(casa)
      return [rateType, fallback] as const
    }),
  )

  return Object.fromEntries(entries) as Record<string, number[]>
}

async function fetchProviderCryptoSparklines(snapshotPrices: CryptoPrice[]) {
  // Run sequentially to avoid triggering CoinGecko rate limits on a cold cache.
  // Next.js per-URL caching (revalidate: 120) means warm renders stay fast.
  const entries: Array<[string, { usd: number[]; ars: number[] }]> = []
  for (const price of snapshotPrices) {
    try {
      const res = await fetch(
        `https://api.coingecko.com/api/v3/coins/${price.coin_id}/market_chart?vs_currency=usd&days=30&interval=daily`,
        {
          next: { revalidate: 120 },
          headers: { Accept: "application/json" },
        },
      )
      if (!res.ok) {
        entries.push([price.coin_id, { usd: [], ars: [] }])
        continue
      }
      const chart = (await res.json()) as CoinMarketChartResponse
      const usd = (chart.prices || []).map((point) => point[1]).slice(-30)
      const ratio = price.price_usd > 0 ? price.price_ars / price.price_usd : 0
      const ars = usd.map((value) => value * ratio)
      entries.push([price.coin_id, { usd, ars }])
    } catch {
      entries.push([price.coin_id, { usd: [], ars: [] }])
    }
  }

  return Object.fromEntries(entries) as Record<string, { usd: number[]; ars: number[] }>
}

function resolveSnapshotKey(price: CryptoPrice): string {
  if (price.sync_run_id) return `run:${price.sync_run_id}`

  const timestamp = new Date(price.created_at).getTime()
  if (Number.isFinite(timestamp)) {
    return String(Math.floor(timestamp / 1000) * 1000)
  }

  return `${price.recorded_at}-${price.id}`
}

function getLatestCryptoSnapshot(history: CryptoPrice[]) {
  if (history.length === 0) {
    return { prices: [] as CryptoPrice[], latestTimestamp: null as string | null }
  }

  const grouped = new Map<string, CryptoPrice[]>()

  for (const entry of history) {
    const key = resolveSnapshotKey(entry)
    const current = grouped.get(key)
    if (current) {
      current.push(entry)
    } else {
      grouped.set(key, [entry])
    }
  }

  const latestGroup = Array.from(grouped.values()).sort((a, b) => {
    const aTs = new Date(a[0]?.created_at || 0).getTime()
    const bTs = new Date(b[0]?.created_at || 0).getTime()
    return bTs - aTs
  })[0]

  if (!latestGroup || latestGroup.length === 0) {
    return { prices: [] as CryptoPrice[], latestTimestamp: null as string | null }
  }

  const latestTimestamp = latestGroup[0]?.created_at || latestGroup[0]?.recorded_at || null

  return {
    prices: latestGroup,
    latestTimestamp,
  }
}

function buildExchangeSparklineByType(history: ExchangeRate[], cutoffIso: string | undefined) {
  const cutoffTime = cutoffIso ? new Date(cutoffIso).getTime() : Number.POSITIVE_INFINITY
  const windowStartTime = cutoffTime - 30 * 24 * 60 * 60 * 1000
  const grouped = history.reduce(
    (acc, entry) => {
      const ts = new Date(entry.created_at).getTime()
      if (!Number.isFinite(ts) || ts > cutoffTime || ts < windowStartTime) return acc
      if (!acc[entry.rate_type]) acc[entry.rate_type] = []
      acc[entry.rate_type].push(entry)
      return acc
    },
    {} as Record<string, ExchangeRate[]>,
  )

  const valuesByType: Record<string, number[]> = {}
  for (const [rateType, entries] of Object.entries(grouped)) {
    // Keep only one point per day (the latest snapshot of that day), up to 30 days.
    const latestByDay = new Map<string, ExchangeRate>()
    for (const entry of entries) {
      const dayKey = entry.recorded_at
      const current = latestByDay.get(dayKey)
      if (!current || new Date(entry.created_at).getTime() > new Date(current.created_at).getTime()) {
        latestByDay.set(dayKey, entry)
      }
    }

    const dailyValues = Array.from(latestByDay.values())
      .sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime())
      .map((entry) => entry.buy_rate)
      .slice(-30)

    if (dailyValues.length >= 2) {
      valuesByType[rateType] = dailyValues
      continue
    }

    // Fallback: use last 30 raw snapshots in the same window when daily data is too sparse.
    valuesByType[rateType] = entries
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((entry) => entry.buy_rate)
      .slice(-30)
  }

  return valuesByType
}

function buildCryptoSparklineByCoin(history: CryptoPrice[], cutoffIso: string | null) {
  const sampleSeries = (values: number[], maxPoints = 30) => {
    if (values.length <= maxPoints) return values
    const sampled: number[] = []
    const step = (values.length - 1) / (maxPoints - 1)
    for (let i = 0; i < maxPoints; i++) {
      const index = Math.min(values.length - 1, Math.round(i * step))
      sampled.push(values[index])
    }
    return sampled
  }

  const cutoffTime = cutoffIso ? new Date(cutoffIso).getTime() : Number.POSITIVE_INFINITY
  const windowStartTime = cutoffTime - 30 * 24 * 60 * 60 * 1000
  const grouped = history.reduce(
    (acc, entry) => {
      const ts = new Date(entry.created_at).getTime()
      if (!Number.isFinite(ts) || ts > cutoffTime || ts < windowStartTime) return acc
      if (!acc[entry.coin_id]) acc[entry.coin_id] = []
      acc[entry.coin_id].push(entry)
      return acc
    },
    {} as Record<string, CryptoPrice[]>,
  )

  const sparklineByCoin: Record<string, { usd: number[]; ars: number[] }> = {}
  for (const [coinId, entries] of Object.entries(grouped)) {
    // Use raw snapshots within the 30-day window to preserve visible movement,
    // then downsample to 30 points for consistent rendering.
    const orderedRaw = entries.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    const rawUsd = orderedRaw.map((entry) => entry.price_usd)
    const rawArs = orderedRaw.map((entry) => entry.price_ars)

    sparklineByCoin[coinId] = {
      usd: sampleSeries(rawUsd.slice(-500)),
      ars: sampleSeries(rawArs.slice(-500)),
    }
  }

  return sparklineByCoin
}

const MESES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

function DashboardUnavailable() {
  return (
    <div className="flex flex-col">
      <Header title="Resumen" subtitle="Resumen de tus finanzas personales" />
      <div className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 lg:p-8">
        <Card role="alert" className="space-y-3 p-6">
          <h2 className="font-display text-lg font-semibold">No pudimos cargar el resumen</h2>
          <p className="text-sm text-muted-foreground">
            Faltan datos necesarios para calcular cifras confiables. Reintentá para ver el resumen completo.
          </p>
          <DashboardRetryButton />
        </Card>
      </div>
    </div>
  )
}

export default async function DashboardPage() {
  const userTimezoneSetting = await getSetting("user_timezone")
  const userTimezone = userTimezoneSetting || DEFAULT_TIMEZONE
  const now = new Date()
  const todayParts = parseDateOnly(getDateOnlyInTZ(now, userTimezone))!
  const currentYear = todayParts.year
  const currentMonth = todayParts.month
  const elapsedDays = Math.max(todayParts.day, 1)
  const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1
  const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear
  const prevMonthLabel = `${MESES_ES[lastMonth - 1]} ${lastMonthYear}`

  const [
    recentTransactions,
    topTransactions,
    currentMonthTotals,
    lastMonthTotals,
    scheduledMonthTotals,
    yearlyTotals,
    initialExchangeRatesResult,
    exchangeHistoryResult,
    cryptoHistoryResult,
    accountsResult,
    cumulativeResult,
    projectionModelSetting,
    projectionSensitivitySetting,
    projectionIncludeTransfersSetting,
    projectionIncludeScheduledExpensesSetting,
    refreshIntervalSetting,
    trackedCryptosSetting,
    customCryptosSetting,
    investmentOverviewResult,
    upcomingMilestonesResult,
  ] = await Promise.all([
    getTransactions({ limit: 5 }),
    getTopTransactionsByAmount({
      limit: 5,
      month: currentMonth,
      year: currentYear,
    }),
    getMonthlyTotals(currentYear, currentMonth),
    getMonthlyTotals(lastMonthYear, lastMonth),
    getMonthlyTotals(currentYear, currentMonth, { isProjected: true }),
    getYearlyTotals(currentYear),
    getLatestExchangeRates(),
    getExchangeRateHistory(5000),
    getCryptoPriceHistory(5000),
    getAccountsWithBalances(),
    getCumulativeBalance(),
    // `getSetting` resuelve primero la preferencia de quien mira y cae al valor
    // del hogar: la configuración de administración fija el predeterminado y
    // cada integrante puede apartarse desde las fichas del resumen.
    getSetting("projection_model"),
    getSetting("projection_sensitivity"),
    getSetting("projection_include_transfers"),
    getSetting("projection_include_scheduled_expenses"),
    getSetting("rates_refresh_interval"),
    getSetting("tracked_cryptos"),
    getSetting("custom_cryptos"),
    getInvestmentOverview(),
    getUpcomingMilestones({ limit: 6 }),
  ])

  const investmentOverview = investmentOverviewResult.success ? investmentOverviewResult.data : null
  if (
    !currentMonthTotals || !lastMonthTotals || !scheduledMonthTotals || !yearlyTotals
    || !accountsResult.success || !cumulativeResult.success || !cumulativeResult.data
    || !initialExchangeRatesResult.success || !investmentOverview
    || !Number.isFinite(investmentOverview.rates.crypto) || investmentOverview.rates.crypto <= 0
  ) {
    return <DashboardUnavailable />
  }

  const exchangeRatesResult = initialExchangeRatesResult

  // Cuentas con saldos calculados para el widget del dashboard
  const dashboardAccounts = accountsResult.accounts.map((account) => ({
    ...account,
    balance: accountsResult.balances[account.id] ?? Number(account.initial_balance),
  }))
  const refreshInterval = parseInt(refreshIntervalSetting || "5")
  const trackedCoinIds = (trackedCryptosSetting || "")
    .split(",")
    .map((coin) => coin.trim())
    .filter(Boolean)

  const customCryptoMetaById = (() => {
    try {
      const parsed = JSON.parse(customCryptosSetting || "[]") as Array<{ id: string; symbol?: string; name?: string }>
      if (!Array.isArray(parsed)) return {} as Record<string, { symbol?: string; name?: string }>
      return Object.fromEntries(
        parsed
          .filter((item) => item?.id)
          .map((item) => [item.id, { symbol: item.symbol, name: item.name }]),
      ) as Record<string, { symbol?: string; name?: string }>
    } catch {
      return {} as Record<string, { symbol?: string; name?: string }>
    }
  })()

  const exchangeRates = exchangeRatesResult.success ? exchangeRatesResult.data : []
  const exchangeHistory = exchangeHistoryResult.success ? exchangeHistoryResult.data : []
  const cryptoHistory = cryptoHistoryResult.success ? cryptoHistoryResult.data : []

  // Calculate KPI data
  const currentIncome = currentMonthTotals?.income.ars || 0
  const currentOperatingExpenses = currentMonthTotals?.expense.ars || 0
  const currentDeductingTransfers = currentMonthTotals?.transfer_deducting?.ars || 0
  const currentBalanceExpenses = currentOperatingExpenses + currentDeductingTransfers
  const balance = currentIncome - currentBalanceExpenses
  const lastIncome = lastMonthTotals?.income.ars || 0
  const lastOperatingExpenses = lastMonthTotals?.expense.ars || 0
  // Neto del mes anterior, con la misma definición que `balance`, para que la
  // ficha del mes tenga contra qué compararse.
  const lastMonthNetARS =
    lastIncome - lastOperatingExpenses - (lastMonthTotals?.transfer_deducting?.ars || 0)

  const daysInMonth = new Date(currentYear, currentMonth, 0).getDate()
  const projectionModel = resolveProjectionModel(projectionModelSetting, "prorated_current")
  // !== "false" (not === "true") so a missing/null setting defaults to the documented "true" default.
  const projectionIncludesTransfers = projectionIncludeTransfersSetting !== "false"
  const projectionIncludesScheduledExpenses = projectionIncludeScheduledExpensesSetting !== "false"
  const projectionSensitivity = resolveProjectionSensitivity(projectionSensitivitySetting, "normal")

  // For projections: use non-savings transfers when transfer inclusion is enabled
  const currentNonSavingsDeductingTransfers = currentMonthTotals?.transfer_deducting_non_savings?.ars || 0
  const lastNonSavingsDeductingTransfers = lastMonthTotals?.transfer_deducting_non_savings?.ars || 0
  const currentBalanceExpensesNonSavings = currentOperatingExpenses + currentNonSavingsDeductingTransfers
  const lastBalanceExpensesNonSavings = lastOperatingExpenses + lastNonSavingsDeductingTransfers

  const currentExpensesForProjection = projectionIncludesTransfers
    ? currentBalanceExpensesNonSavings
    : currentOperatingExpenses
  const lastExpensesForProjection = projectionIncludesTransfers
    ? lastBalanceExpensesNonSavings
    : lastOperatingExpenses

  // Movimientos programados (Bola de Cristal) del mes en curso, mismo criterio de transferencias
  const scheduledOperatingExpenses = scheduledMonthTotals?.expense.ars || 0
  const scheduledNonSavingsDeductingTransfers = scheduledMonthTotals?.transfer_deducting_non_savings?.ars || 0
  const scheduledBalanceExpensesNonSavings = scheduledOperatingExpenses + scheduledNonSavingsDeductingTransfers
  // Incluye programados con fecha ya pasada pero no confirmados/eliminados: no hay concepto de "vencido" para movimientos programados.
  const scheduledExpensesRemaining = projectionIncludesTransfers
    ? scheduledBalanceExpensesNonSavings
    : scheduledOperatingExpenses

  const projectedIncome = resolveIncomeProjectedValue(
    projectionModel,
    currentIncome,
    lastIncome,
    elapsedDays,
    daysInMonth,
    projectionSensitivity,
  )
  const statisticalExpenses = resolveExpenseProjectedValue(
    projectionModel,
    currentExpensesForProjection,
    lastExpensesForProjection,
    elapsedDays,
    daysInMonth,
    projectionSensitivity,
  )
  const projectedExpenses = resolveExpenseProjectedValueWithFloor(
    projectionModel,
    statisticalExpenses,
    currentExpensesForProjection,
    scheduledExpensesRemaining,
    projectionIncludesScheduledExpenses,
  )
  const projectedExpenseRate = calculateExpenseRate(projectedIncome, projectedExpenses)
  const currentExpenseRate = calculateExpenseRate(currentIncome, currentExpensesForProjection)
  const savingsRateProjected = calculateSavingsRate(projectedIncome, projectedExpenses)
  const savingsRateActual = calculateSavingsRate(currentIncome, currentExpensesForProjection)
  const incomeChange = calculateMonthOverMonthChange(currentIncome, lastIncome)
  const expenseChange = calculateMonthOverMonthChange(currentOperatingExpenses, lastOperatingExpenses)

  const projectedIsDegenerate = isProjectionDegenerate(projectedIncome, projectedExpenseRate)
  const actualIsDegenerate = isProjectionDegenerate(currentIncome, currentExpenseRate)
  const projectedSavingsAmount = projectedIncome - projectedExpenses
  const actualSavingsAmount = currentIncome - currentExpensesForProjection

  const kpiData = {
    totalIncome: currentIncome,
    totalExpenses: currentOperatingExpenses,
    actualExpensesForProjection: currentExpensesForProjection,
    projectedExpenses,
    projectedExpenseRate,
    currentExpenseRate,
    projectionModel,
    projectionIncludesTransfers,
    projectionIncludesScheduledExpenses,
    projectedIsDegenerate,
    actualIsDegenerate,
    projectedSavingsAmount,
    actualSavingsAmount,
    balance,
    savingsRateActual,
    savingsRateProjected,
    incomeChange,
    expenseChange,
  }

  const cumulativeBalance = cumulativeResult.success && cumulativeResult.data
    ? cumulativeResult.data
    : null
  const investmentTotal = investmentOverview.total
  const liquidNetWorth = calculateLiquidNetWorthFromAccounts(dashboardAccounts)
  const netWorthBreakdown = calculateNetWorthUsd({
    liquid: liquidNetWorth,
    investments: {
      ars: investmentTotal.cash_ars + investmentTotal.value_ars,
      usd: investmentTotal.cash_usd + investmentTotal.value_usd,
    },
    rate: investmentOverview.rates.crypto,
  })

  // SaldoActualCard muestra el saldo acumulado vivo (cumulativeBalance, incluye todo hasta hoy)
  // más un desglose de contexto: cierre del mes anterior → delta del mes en curso.
  // getCumulativeBalance ya incluye el mes en curso, así que el cierre del mes previo
  // se obtiene restando el neto del mes en curso.
  const currentMonthNetARS =
    (currentMonthTotals?.income.ars || 0) -
    (currentMonthTotals?.expense.ars || 0) -
    (currentMonthTotals?.transfer_deducting?.ars || 0)
  const prevMonthClosingARS = (cumulativeBalance?.balance.ars ?? 0) - currentMonthNetARS

  const rateLabels: Record<string, string> = {
    usd_oficial: "Oficial",
    usd_crypto: "Crypto",
    usd_tarjeta: "Tarjeta",
    usd_mep: "MEP",
  }

  const formattedRates = exchangeRates.map((rate) => ({
    type: rate.rate_type,
    label: rateLabels[rate.rate_type] || rate.rate_type,
    buy: rate.buy_rate,
    sell: rate.sell_rate,
    spread: rate.spread,
  }))

  // Format recent transactions for component
  const formattedTransactions = recentTransactions.map((t) => ({
    id: t.id,
    description: t.description || "Sin descripción",
    category: t.category?.name || "Sin categoría",
    amount: t.amount_ars,
    type: t.transaction_type as "expense" | "income" | "transfer",
    date: t.transaction_occurred_at || t.transaction_date,
    creator: t.creator,
  }))

  const formattedTopTransactions = topTransactions.map((t) => ({
    id: t.id,
    description: t.description || "Sin descripción",
    category: t.category?.name || "Sin categoría",
    amount: t.amount_ars,
    type: t.transaction_type as "expense" | "income" | "transfer",
    date: t.transaction_occurred_at || t.transaction_date,
    creator: t.creator,
  }))

  // Calculate yearly balance data
  const yearlyIncome = yearlyTotals?.income || { ars: 0, usd_oficial: 0, usd_crypto: 0 }
  const yearlyExpenses = yearlyTotals?.expense || { ars: 0, usd_oficial: 0, usd_crypto: 0 }
  const yearlyDeductingTransfers = yearlyTotals?.transfer_deducting || { ars: 0, usd_oficial: 0, usd_crypto: 0 }
  const effectiveYearlyExpenses = {
    ars: yearlyExpenses.ars + yearlyDeductingTransfers.ars,
    usd_oficial: yearlyExpenses.usd_oficial + yearlyDeductingTransfers.usd_oficial,
    usd_crypto: yearlyExpenses.usd_crypto + yearlyDeductingTransfers.usd_crypto,
  }
  const yearlyBalance = {
    ars: yearlyIncome.ars - effectiveYearlyExpenses.ars,
    usd_oficial: yearlyIncome.usd_oficial - effectiveYearlyExpenses.usd_oficial,
    usd_crypto: yearlyIncome.usd_crypto - effectiveYearlyExpenses.usd_crypto,
  }
  const yearlyOperationalAdjustments =
    yearlyTotals?.transfer_deducting_non_savings?.ars || 0
  const balanceUsed = yearlyIncome.ars > 0
    ? ((yearlyExpenses.ars + yearlyOperationalAdjustments) / yearlyIncome.ars) * 100
    : 0

  const balanceData = {
    year: currentYear,
    totalIncome: yearlyIncome,
    totalExpenses: effectiveYearlyExpenses,
    balance: yearlyBalance,
    balanceUsed,
  }

  // Calculate days until next Veraz check using configured interval
  const upcomingMilestones = upcomingMilestonesResult.data
  const todayDateOnly = getDateOnlyInTZ(now, userTimezone)

  const latestExchangeTimestamp = exchangeRates
    .map((rate) => rate.created_at)
    .sort((a, b) => new Date(b).getTime() - new Date(a).getTime())[0]
  const lastUpdated = latestExchangeTimestamp
    ? formatDateTimeInTZ(latestExchangeTimestamp, userTimezone)
    : "-"

  const latestCryptoSnapshot = getLatestCryptoSnapshot(cryptoHistory)
  const filteredLatestCryptoPrices =
    trackedCoinIds.length > 0
      ? latestCryptoSnapshot.prices.filter((price) => trackedCoinIds.includes(price.coin_id))
      : latestCryptoSnapshot.prices

  const missingTrackedCoinIds =
    trackedCoinIds.length > 0
      ? trackedCoinIds.filter((coinId) => !filteredLatestCryptoPrices.some((price) => price.coin_id === coinId))
      : []

  const liveMissingCryptoPrices = await fetchLiveCryptoFallbackByIds(missingTrackedCoinIds)
  const mergedLatestCryptoPrices = [...filteredLatestCryptoPrices, ...liveMissingCryptoPrices].sort(
    (a, b) => (b.market_cap_usd || 0) - (a.market_cap_usd || 0),
  )

  const exchangeSparklineFallback = buildExchangeSparklineByType(exchangeHistory, latestExchangeTimestamp)
  const cryptoSparklineFallback = buildCryptoSparklineByCoin(cryptoHistory, latestCryptoSnapshot.latestTimestamp)

  const [exchangeSparklineProvider, cryptoSparklineProvider] = await Promise.all([
    fetchProviderExchangeSparklines(),
    fetchProviderCryptoSparklines(mergedLatestCryptoPrices),
  ])

  const exchangeSparklineByType = Object.fromEntries(
    Object.keys(DOLAR_CASA_TO_RATE_TYPE).map((casa) => {
      const rateType = DOLAR_CASA_TO_RATE_TYPE[casa]
      const provider = exchangeSparklineProvider[rateType] || []
      const fallback = exchangeSparklineFallback[rateType] || []
      return [rateType, provider.length > 1 ? provider : fallback]
    }),
  ) as Record<string, number[]>

  const latestCryptoPricesWithSparklines = mergedLatestCryptoPrices.map((price) => {
    const customMeta = customCryptoMetaById[price.coin_id]
    return {
      id: price.coin_id,
      symbol: customMeta?.symbol || price.symbol,
      name: customMeta?.name || price.name,
      color: CRYPTO_COLORS[price.coin_id] || "#888888",
      price_usd: price.price_usd,
      price_ars: price.price_ars,
      market_cap_usd: price.market_cap_usd || 0,
      change_24h_usd: price.change_24h_usd || 0,
      change_24h_ars: price.change_24h_ars || 0,
      sparkline_usd:
        (cryptoSparklineProvider[price.coin_id]?.usd?.length || 0) > 1
          ? cryptoSparklineProvider[price.coin_id].usd
          : cryptoSparklineFallback[price.coin_id]?.usd || [],
      sparkline_ars:
        (cryptoSparklineProvider[price.coin_id]?.ars?.length || 0) > 1
          ? cryptoSparklineProvider[price.coin_id].ars
          : cryptoSparklineFallback[price.coin_id]?.ars || [],
    }
  })

  const latestCryptoUpdated = latestCryptoSnapshot.latestTimestamp
    ? formatDateTimeInTZ(latestCryptoSnapshot.latestTimestamp, userTimezone)
    : null

  return (
    <div className="flex flex-col">
      <AutoSyncOnLoad enabled={!isDemoMode()} />
      <Header title="Resumen" subtitle="Resumen de tus finanzas personales" />

      <div className="mx-auto w-full max-w-[1600px] space-y-10 p-4 sm:p-6 lg:p-8">
        <section aria-labelledby="resumen-posicion" className="space-y-5">
          <h2 id="resumen-posicion" className="tri-section-heading">01 — Posición y resultado</h2>
          <NetWorthCard breakdown={netWorthBreakdown} />
          <KPICards
            data={kpiData}
            cumulativeBalance={cumulativeBalance}
            prevMonthLabel={prevMonthLabel}
            prevMonthClosingARS={prevMonthClosingARS}
            lastMonthNetARS={lastMonthNetARS}
          />
        </section>

        <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <section aria-labelledby="resumen-movimiento" className="min-w-0 space-y-5">
            <h2 id="resumen-movimiento" className="tri-section-heading">02 — Movimiento</h2>
            <RecentTransactions transactions={formattedTransactions} />
            <TopTransactions initialTransactions={formattedTopTransactions} initialScope="month" />
            <BalanceSummary data={balanceData} />
          </section>

          <section aria-labelledby="resumen-cuentas" className="min-w-0 space-y-5">
            <h2 id="resumen-cuentas" className="tri-section-heading">03 — Cuentas y próximos hitos</h2>
            <AccountsSummaryWidget accounts={dashboardAccounts} />
            <UpcomingMilestones milestones={upcomingMilestones} today={todayDateOnly} />
          </section>
        </div>

        <section aria-labelledby="resumen-cotizaciones" className="space-y-5">
          <h2 id="resumen-cotizaciones" className="tri-section-heading">04 — Cotizaciones</h2>
          <div className="grid items-start gap-6 xl:grid-cols-2">
            <ExchangeRatesPanel rates={formattedRates} lastUpdated={lastUpdated} sparklineByType={exchangeSparklineByType} />
            <CryptoPricesPanel
              refreshInterval={refreshInterval}
              mode="history"
              initialPrices={latestCryptoPricesWithSparklines}
              lastUpdated={latestCryptoUpdated}
              trackedCoinIds={trackedCoinIds}
            />
          </div>
        </section>
      </div>
    </div>
  )
}
