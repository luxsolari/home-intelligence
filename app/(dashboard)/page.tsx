import { Header } from "@/components/layout/header"
import { KPICards } from "@/components/dashboard/kpi-cards"
import { ExchangeRatesPanel } from "@/components/dashboard/exchange-rates-panel"
import { RecentTransactions } from "@/components/dashboard/recent-transactions"
import { BalanceSummary } from "@/components/dashboard/balance-summary"
import { VerazAlert } from "@/components/dashboard/veraz-alert"
import { AssetsSummary } from "@/components/dashboard/assets-summary"
import { CryptoPricesPanel } from "@/components/cotizaciones/crypto-prices-panel"
import { getTransactions, getMonthlyTotals, getYearlyTotals } from "@/lib/actions/transactions"
import { getLatestExchangeRates } from "@/lib/actions/exchange-rates"
import { getAssets } from "@/lib/actions/assets"
import { getSetting } from "@/lib/actions/settings"
import { syncExchangeRatesFromAPI } from "@/lib/actions/exchange-rates"
import { syncCryptoPricesFromAPI } from "@/lib/actions/crypto-prices"
import {
  calculateExpenseRate,
  calculateMonthOverMonthChange,
  calculateSavingsRate,
  resolveExpenseProjectedValue,
  resolveIncomeProjectedValue,
  resolveProjectionModel,
  resolveProjectionSensitivity,
} from "@/lib/projections"
import { formatDateCompactAR } from "@/lib/utils"

export default async function DashboardPage() {
  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() + 1
  const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1
  const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear

  const [
    recentTransactions,
    currentMonthTotals,
    lastMonthTotals,
    yearlyTotals,
    initialExchangeRatesResult,
    assetsResult,
    lastVerazCheck,
    verazIntervalSetting,
    autoSyncRatesSetting,
    savingsProjectionModelSetting,
    legacySavingsIncomeProjectionModelSetting,
    expenseKpiProjectionModelSetting,
    expenseProjectionIncludeTransfersSetting,
    savingsProjectionIncludeTransfersSetting,
    projectionSensitivitySetting,
    refreshIntervalSetting,
    lastSyncTimeSetting,
  ] = await Promise.all([
    getTransactions({ limit: 5 }),
    getMonthlyTotals(currentYear, currentMonth),
    getMonthlyTotals(lastMonthYear, lastMonth),
    getYearlyTotals(currentYear),
    getLatestExchangeRates(),
    getAssets(),
    getSetting("ultimo_veraz"),
    getSetting("veraz_interval_days"),
    getSetting("auto_sync_rates"),
    getSetting("savings_projection_model"),
    getSetting("savings_projection_income_model"),
    getSetting("expense_projection_model"),
    getSetting("expense_projection_include_transfers"),
    getSetting("savings_projection_include_transfers"),
    getSetting("projection_sensitivity"),
    getSetting("rates_refresh_interval"),
    getSetting("last_exchange_rates_sync"),
  ])

  // Trigger sync via API if auto-sync is enabled and enough time has passed
  // This is done asynchronously via background fetch to avoid blocking page render
  if (autoSyncRatesSetting === "true") {
    const refreshIntervalMinutes = parseInt(refreshIntervalSetting || "5", 10)
    const lastSyncTime = lastSyncTimeSetting ? new Date(lastSyncTimeSetting) : null
    const shouldSync =
      !lastSyncTime || (now.getTime() - lastSyncTime.getTime()) / (1000 * 60) >= refreshIntervalMinutes

    if (shouldSync) {
      // Trigger both exchange rates and crypto prices sync in background (non-blocking)
      Promise.all([
        fetch("/api/sync/exchange-rates", { method: "GET" }).catch(() => {
          // Silently fail - sync will retry on next page load
        }),
        syncCryptoPricesFromAPI().catch(() => {
          // Silently fail - sync will retry on next page load
        }),
      ])
    }
  }

  let exchangeRatesResult = initialExchangeRatesResult

  const verazInterval = verazIntervalSetting ? parseInt(verazIntervalSetting) : 90
  const refreshInterval = parseInt(refreshIntervalSetting || "5")

  const exchangeRates = exchangeRatesResult.success ? exchangeRatesResult.data : []
  const assets = assetsResult.success && assetsResult.data ? assetsResult.data : []

  // Calculate KPI data
  const currentIncome = currentMonthTotals?.income.ars || 0
  const currentOperatingExpenses = currentMonthTotals?.expense.ars || 0
  const currentDeductingTransfers = currentMonthTotals?.transfer_deducting?.ars || 0
  const currentBalanceExpenses = currentOperatingExpenses + currentDeductingTransfers
  const balance = currentIncome - currentBalanceExpenses
  const lastIncome = lastMonthTotals?.income.ars || 0
  const lastOperatingExpenses = lastMonthTotals?.expense.ars || 0

  const elapsedDays = Math.max(now.getDate(), 1)
  const daysInMonth = new Date(currentYear, currentMonth, 0).getDate()
  const savingsProjectionModel = resolveProjectionModel(
    savingsProjectionModelSetting || legacySavingsIncomeProjectionModelSetting,
    "prorated_current",
  )
  const expenseKpiProjectionModel = resolveProjectionModel(expenseKpiProjectionModelSetting, "actual_to_date")
  const expenseProjectionIncludesTransfers = expenseProjectionIncludeTransfersSetting === "true"
  const savingsProjectionIncludesTransfers = savingsProjectionIncludeTransfersSetting === "true"
  const projectionSensitivity = resolveProjectionSensitivity(projectionSensitivitySetting, "normal")

  const lastDeductingTransfers = lastMonthTotals?.transfer_deducting?.ars || 0
  const lastBalanceExpenses = lastOperatingExpenses + lastDeductingTransfers

  // For projections: use non-savings transfers when transfer inclusion is enabled
  const currentNonSavingsDeductingTransfers = currentMonthTotals?.transfer_deducting_non_savings?.ars || 0
  const lastNonSavingsDeductingTransfers = lastMonthTotals?.transfer_deducting_non_savings?.ars || 0
  const currentBalanceExpensesNonSavings = currentOperatingExpenses + currentNonSavingsDeductingTransfers
  const lastBalanceExpensesNonSavings = lastOperatingExpenses + lastNonSavingsDeductingTransfers

  const currentExpensesForExpenseProjection = expenseProjectionIncludesTransfers
    ? currentBalanceExpensesNonSavings
    : currentOperatingExpenses
  const lastExpensesForExpenseProjection = expenseProjectionIncludesTransfers
    ? lastBalanceExpensesNonSavings
    : lastOperatingExpenses

  const currentExpensesForSavingsProjection = savingsProjectionIncludesTransfers
    ? currentBalanceExpensesNonSavings
    : currentOperatingExpenses
  const lastExpensesForSavingsProjection = savingsProjectionIncludesTransfers
    ? lastBalanceExpensesNonSavings
    : lastOperatingExpenses
  const projectedIncome = resolveIncomeProjectedValue(
    savingsProjectionModel,
    currentIncome,
    lastIncome,
    elapsedDays,
    daysInMonth,
    projectionSensitivity,
  )
  const projectedExpenses = resolveExpenseProjectedValue(
    expenseKpiProjectionModel,
    currentExpensesForExpenseProjection,
    lastExpensesForExpenseProjection,
    elapsedDays,
    daysInMonth,
    projectionSensitivity,
  )
  const projectedExpensesForSavings = resolveExpenseProjectedValue(
    savingsProjectionModel,
    currentExpensesForSavingsProjection,
    lastExpensesForSavingsProjection,
    elapsedDays,
    daysInMonth,
    projectionSensitivity,
  )
  const projectedExpenseRate = calculateExpenseRate(projectedIncome, projectedExpenses)
  const currentExpenseRate = calculateExpenseRate(currentIncome, currentExpensesForExpenseProjection)
  const savingsRateProjected = calculateSavingsRate(projectedIncome, projectedExpensesForSavings)
  const savingsRateActual = calculateSavingsRate(currentIncome, currentExpensesForSavingsProjection)
  const incomeChange = calculateMonthOverMonthChange(currentIncome, lastIncome)
  const expenseChange = calculateMonthOverMonthChange(currentOperatingExpenses, lastOperatingExpenses)

  const kpiData = {
    totalIncome: currentIncome,
    totalExpenses: currentOperatingExpenses,
    projectionBaseCurrentExpenses: currentOperatingExpenses,
    projectedExpenses,
    projectedExpenseRate,
    currentExpenseRate,
    expenseKpiProjectionModel,
    expenseProjectionIncludesTransfers,
    savingsProjectionModel,
    savingsProjectionIncludesTransfers,
    balance,
    savingsRateActual,
    savingsRateProjected,
    incomeChange,
    expenseChange,
  }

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
    date: t.transaction_date,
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
  const balanceUsed = yearlyIncome.ars > 0 ? (effectiveYearlyExpenses.ars / yearlyIncome.ars) * 100 : 0

  const balanceData = {
    year: currentYear,
    totalIncome: yearlyIncome,
    totalExpenses: effectiveYearlyExpenses,
    balance: yearlyBalance,
    balanceUsed,
  }

  // Format assets for component
  const formattedAssets = assets.map((a) => ({
    name: a.name,
    amountUsd: a.amount_usd,
    amountArs: a.amount_ars,
  }))

  // Calculate days until next Veraz check using configured interval
  let daysUntilNext = verazInterval
  if (lastVerazCheck) {
    const lastCheckDate = new Date(lastVerazCheck)
    const nextCheckDate = new Date(lastCheckDate)
    nextCheckDate.setDate(nextCheckDate.getDate() + verazInterval)
    daysUntilNext = Math.ceil((nextCheckDate.getTime() - now.getTime()) / (1000 * 60 * 60 * 24))
  }

  const lastUpdated = formatDateCompactAR(now, { includeTime: true })

  return (
    <div className="flex flex-col">
      <Header title="Dashboard" subtitle="Resumen de tus finanzas personales" />

      <div className="space-y-6 p-6">
        {/* Veraz Alert */}
        <VerazAlert lastCheck={lastVerazCheck || "No registrado"} daysUntilNext={daysUntilNext} />

        {/* KPI Cards */}
        <KPICards data={kpiData} />

        {/* Main Content Grid */}
        <div className="grid gap-6 lg:grid-cols-3">
          {/* Left Column - 2/3 width */}
          <div className="space-y-6 lg:col-span-2">
            <RecentTransactions transactions={formattedTransactions} />
            <BalanceSummary data={balanceData} />
          </div>

          {/* Right Column - 1/3 width */}
          <div className="space-y-6">
            <ExchangeRatesPanel rates={formattedRates} lastUpdated={lastUpdated} />
            <CryptoPricesPanel refreshInterval={refreshInterval} />
            <AssetsSummary assets={formattedAssets} />
          </div>
        </div>
      </div>
    </div>
  )
}
