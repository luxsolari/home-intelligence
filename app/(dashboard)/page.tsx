import { Header } from "@/components/layout/header"
import { KPICards } from "@/components/dashboard/kpi-cards"
import { ExchangeRatesPanel } from "@/components/dashboard/exchange-rates-panel"
import { RecentTransactions } from "@/components/dashboard/recent-transactions"
import { BalanceSummary } from "@/components/dashboard/balance-summary"
import { VerazAlert } from "@/components/dashboard/veraz-alert"
import { AssetsSummary } from "@/components/dashboard/assets-summary"
import { getTransactions, getMonthlyTotals, getYearlyTotals } from "@/lib/actions/transactions"
import { getLatestExchangeRates } from "@/lib/actions/exchange-rates"
import { getAssets } from "@/lib/actions/assets"
import { getSetting } from "@/lib/actions/settings"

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
    exchangeRatesResult,
    assetsResult,
    lastVerazCheck,
    verazIntervalSetting,
  ] = await Promise.all([
    getTransactions({ limit: 5 }),
    getMonthlyTotals(currentYear, currentMonth),
    getMonthlyTotals(lastMonthYear, lastMonth),
    getYearlyTotals(currentYear),
    getLatestExchangeRates(),
    getAssets(),
    getSetting("ultimo_veraz"),
    getSetting("veraz_interval_days"),
  ])

  const verazInterval = verazIntervalSetting ? parseInt(verazIntervalSetting) : 90

  const exchangeRates = exchangeRatesResult.success ? exchangeRatesResult.data : []
  const assets = assetsResult.success && assetsResult.data ? assetsResult.data : []

  // Calculate KPI data
  const currentIncome = currentMonthTotals?.income.ars || 0
  const currentExpenses = currentMonthTotals?.expense.ars || 0
  const balance = currentIncome - currentExpenses
  const savingsRate = currentIncome > 0 ? ((currentIncome - currentExpenses) / currentIncome) * 100 : 0

  const lastIncome = lastMonthTotals?.income.ars || 0
  const lastExpenses = lastMonthTotals?.expense.ars || 0
  const incomeChange = lastIncome > 0 ? ((currentIncome - lastIncome) / lastIncome) * 100 : 0
  const expenseChange = lastExpenses > 0 ? ((currentExpenses - lastExpenses) / lastExpenses) * 100 : 0

  const kpiData = {
    totalIncome: currentIncome,
    totalExpenses: currentExpenses,
    balance,
    savingsRate,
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
  const yearlyBalance = {
    ars: yearlyIncome.ars - yearlyExpenses.ars,
    usd_oficial: yearlyIncome.usd_oficial - yearlyExpenses.usd_oficial,
    usd_crypto: yearlyIncome.usd_crypto - yearlyExpenses.usd_crypto,
  }
  const balanceUsed = yearlyIncome.ars > 0 ? (yearlyExpenses.ars / yearlyIncome.ars) * 100 : 0

  const balanceData = {
    year: currentYear,
    totalIncome: yearlyIncome,
    totalExpenses: yearlyExpenses,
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

  const lastUpdated = now.toLocaleDateString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })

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
            <AssetsSummary assets={formattedAssets} />
          </div>
        </div>
      </div>
    </div>
  )
}
