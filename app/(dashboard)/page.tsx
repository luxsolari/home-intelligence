import { Suspense } from "react"
import { Header } from "@/components/layout/navigation"
import { Card } from "@/components/ui/display"
import { DashboardRetryButton, AutoSyncOnLoad } from "@/components/layout/app-effects"
import {
  KPICards,
  BalanceSummary,
  UpcomingMilestones,
  AccountsSummaryWidget,
} from "@/features/dashboard/ui/overview-widgets"
import { NetWorthCard } from "@/features/dashboard/ui/financial-cards"
import { RecentTransactions, TopTransactions } from "@/features/dashboard/ui/transaction-panels"
import { MarketSection } from "@/features/dashboard/ui/market-section"
import { isDemoMode } from "@/lib/constants"
import {
  getTopTransactionsByAmount,
  getTransactions,
} from "@/features/transactions/queries"
import { getDashboardMarketHistory } from "@/features/market/actions"
import { getUpcomingMilestones } from "@/features/dashboard/attention"
import { getBalancePageSnapshot } from "@/lib/balance-page"
import { previousClosingDate } from "@/features/dashboard/partial-diagnostics"
import { PeriodDiagnosticsDialog } from "@/features/dashboard/ui/period-diagnostics-dialog"
import type { PeriodLabel } from "@/features/dashboard/period-diagnostics"
import { getSettingsMap } from "@/features/settings/actions"
import { getCurrentProfile } from "@/features/people/profiles"
import { calculateLiquidNetWorthFromAccounts, calculateNetWorthUsd } from "@/lib/money-utils"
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
} from "@/features/projections/rules"
import {
  DEFAULT_TIMEZONE,
  getDateOnlyInTZ,
  parseDateOnly,
} from "@/lib/date-utils"

const MESES_ES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"]

function DashboardUnavailable({ reviewRequired = false }: { reviewRequired?: boolean }) {
  return (
    <div className="flex flex-col">
      <Header title="Resumen" subtitle="Resumen de tus finanzas personales" />
      <div className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 lg:p-8">
        <Card role="alert" className="space-y-3 p-6">
          <h2 className="font-display text-lg font-semibold">No pudimos cargar el resumen</h2>
          <p className="text-sm text-muted-foreground">
            {reviewRequired ? "Inversiones no disponibles: una cartera requiere revisión manual por operaciones futuras o información incompleta." : "Faltan datos necesarios para calcular cifras confiables. Reintentá para ver el resumen completo."}
          </p>
          <DashboardRetryButton />
        </Card>
      </div>
    </div>
  )
}

export default async function DashboardPage() {
  const [settingsMap, profile] = await Promise.all([getSettingsMap(), getCurrentProfile()])
  const userTimezone = settingsMap.user_timezone || DEFAULT_TIMEZONE
  const projectionModelSetting = settingsMap.projection_model
  const projectionSensitivitySetting = settingsMap.projection_sensitivity
  const projectionIncludeTransfersSetting = settingsMap.projection_include_transfers
  const projectionIncludeScheduledExpensesSetting = settingsMap.projection_include_scheduled_expenses
  const refreshIntervalSetting = settingsMap.rates_refresh_interval
  const trackedCryptosSetting = settingsMap.tracked_cryptos
  const customCryptosSetting = settingsMap.custom_cryptos
  const now = new Date()

  const [
    recentTransactions,
    financialSnapshotResult,
    marketHistoryResult,
    upcomingMilestonesResult,
  ] = await Promise.all([
    getTransactions({ limit: 5 }),
    getBalancePageSnapshot(null, null, true).then(
      (snapshot) => ({ snapshot, reviewRequired: false }),
      (error: unknown) => ({ snapshot: null, reviewRequired: error instanceof Error && error.message.includes("revisión manual") }),
    ),
    getDashboardMarketHistory(),
    getUpcomingMilestones({ limit: 6 }),
  ])

  const financialSnapshot = financialSnapshotResult.snapshot
  const investmentOverview = financialSnapshot?.investment
  const currentMonthTotals = financialSnapshot?.periods.current
  const lastMonthTotals = financialSnapshot?.periods.previous
  const scheduledMonthTotals = financialSnapshot?.periods.scheduled
  const yearlyTotals = financialSnapshot?.periods.year
  if (
    !currentMonthTotals || !lastMonthTotals || !scheduledMonthTotals || !yearlyTotals
    || !financialSnapshot
    || !investmentOverview
    || !Number.isFinite(investmentOverview.rates.crypto) || investmentOverview.rates.crypto <= 0
  ) {
    return <DashboardUnavailable reviewRequired={financialSnapshotResult.reviewRequired} />
  }
  const periodNotice = (label: string, period: PeriodLabel, partial: typeof currentMonthTotals.partial) => {
    const currencies = [partial?.ars && "ARS", partial?.usd_oficial && "USD Oficial", partial?.usd_crypto && "USD Crypto"].filter(Boolean)
    return currencies.length ? <div role="status" className="text-sm text-muted-foreground" key={period}>{label} parcial: {currencies.join(", ")}. Faltan equivalentes de moneda; se muestra el subtotal conocido y las comparaciones y proyecciones pueden ser parciales. {(["ars", "usd_oficial", "usd_crypto"] as const).filter(currency => partial[currency]).map(currency => <span className="ml-2" key={currency}><PeriodDiagnosticsDialog title={label} label={period} currency={currency} year={currentYear} month={currentMonth} diagnostics={financialSnapshot.periodDiagnostics} /></span>)}</div> : null
  }

  const todayParts = parseDateOnly(financialSnapshot.referenceDate)
  if (!todayParts) return <DashboardUnavailable />
  const currentYear = todayParts.year
  const currentMonth = todayParts.month
  const elapsedDays = todayParts.day
  const lastMonth = currentMonth === 1 ? 12 : currentMonth - 1
  const lastMonthYear = currentMonth === 1 ? currentYear - 1 : currentYear
  const prevMonthLabel = `${MESES_ES[lastMonth - 1]} ${lastMonthYear}`
  // This later query uses the same period, but not the snapshot's MVCC view.
  const topTransactionsResult = await getTopTransactionsByAmount({ limit: 5, month: currentMonth, year: currentYear }).then(
    (transactions) => ({ transactions, failed: false }),
    () => ({ transactions: [], failed: true }),
  )

  const undatedCurrencies = [financialSnapshot.undatedReportActivity.ars && "ARS", financialSnapshot.undatedReportActivity.usd_oficial && "USD Oficial", financialSnapshot.undatedReportActivity.usd_crypto && "USD Crypto"].filter(Boolean)
  const unknownAccounts = financialSnapshot.accounts.filter((account) => financialSnapshot.accountBalanceKnown[account.id] !== true)
  const dashboardAccounts = financialSnapshot.accounts.filter((account) => financialSnapshot.accountBalanceKnown[account.id] === true).map((account) => ({
    ...account,
    balance: financialSnapshot.accountBalances[account.id],
  }))
  const liquidPartial = {
    ars: unknownAccounts.some((account) => account.type !== "investment" && account.currency === "ARS"),
    usd: unknownAccounts.some((account) => account.type !== "investment" && account.currency === "USD"),
  }
  const refreshInterval = parseInt(refreshIntervalSetting || "5")


  // Calculate KPI data
  const currentIncome = currentMonthTotals?.income.ars || 0
  const currentOperatingExpenses = currentMonthTotals?.expense.ars || 0
  const currentDeductingTransfers = currentMonthTotals?.transfer_deducting?.ars || 0
  const currentBalanceExpenses = currentOperatingExpenses + currentDeductingTransfers
  const balance = currentIncome - currentBalanceExpenses
  const lastIncome = lastMonthTotals?.income.ars || 0
  const lastOperatingExpenses = lastMonthTotals?.expense.ars || 0
  // Use the same balance definition for the previous-month comparison.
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

  // Current-month scheduled movements use the same transfer rule.
  const scheduledOperatingExpenses = scheduledMonthTotals?.expense.ars || 0
  const scheduledNonSavingsDeductingTransfers = scheduledMonthTotals?.transfer_deducting_non_savings?.ars || 0
  const scheduledBalanceExpensesNonSavings = scheduledOperatingExpenses + scheduledNonSavingsDeductingTransfers
  // A past scheduled date stays included until confirmed or deleted.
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

  const previousClosing = currentMonth === 1
    ? { balance: financialSnapshot.carryIn, partial: financialSnapshot.carryInPartial, future: false }
    : financialSnapshot.monthlyClosings[`${lastMonthYear}-${String(lastMonth).padStart(2, "0")}`]
  const cumulativeBalance = {
    balance: financialSnapshot.balance,
    partial: financialSnapshot.balancePartial,
    previousClosingPartial: previousClosing?.partial.ars,
    diagnostics: financialSnapshot.diagnostics,
    diagnosticsDate: financialSnapshot.referenceDate,
    previousDate: previousClosingDate(currentYear, currentMonth),
    firstTransactionDate: financialSnapshot.firstTransactionDate,
  }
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

  const prevMonthClosingARS = previousClosing && !previousClosing.future ? previousClosing.balance.ars : undefined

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

  const formattedTopTransactions = topTransactionsResult.transactions.map((t) => ({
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

  return (
    <div className="flex flex-col">
      <AutoSyncOnLoad enabled={!isDemoMode() && profile?.role === "admin"} />
      <Header title="Resumen" subtitle="Resumen de tus finanzas personales" />

      <div className="mx-auto w-full max-w-[1600px] space-y-10 p-4 sm:p-6 lg:p-8">
        <section aria-labelledby="resumen-posicion" className="space-y-5">
          <h2 id="resumen-posicion" className="tri-section-heading">01 — Posición y resultado</h2>
          <NetWorthCard breakdown={netWorthBreakdown} unpricedAssets={investmentOverview.total.unpriced_asset_count} liquidPartial={liquidPartial} />
          {(investmentOverview.cashPartial?.ars !== false || investmentOverview.cashPartial?.usd !== false) && <p role="status" className="text-sm text-muted-foreground">Patrimonio neto y carteras / activos parciales: efectivo de inversiones {[investmentOverview.cashPartial?.ars !== false && "ARS", investmentOverview.cashPartial?.usd !== false && "USD"].filter(Boolean).join(" y ")} tiene transferencias sin fecha o información incompleta. Se muestra el subtotal conocido.</p>}
          {undatedCurrencies.length > 0 && <p role="status" className="text-sm text-muted-foreground">Las cifras mensuales, comparaciones y proyecciones pueden ser parciales en {undatedCurrencies.join(", ")}: hay movimientos sin fecha que no se pueden asignar a un período.</p>}
          {[periodNotice("Mes actual", "current", currentMonthTotals.partial), periodNotice("Mes anterior", "previous", lastMonthTotals.partial), periodNotice("Programado", "scheduled", scheduledMonthTotals.partial)]}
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
            <TopTransactions initialTransactions={formattedTopTransactions} initialLoadError={topTransactionsResult.failed} initialScope="month" referenceDate={financialSnapshot.referenceDate} />
            {undatedCurrencies.length > 0 && <p role="status" className="text-sm text-muted-foreground">El balance anual puede ser parcial en {undatedCurrencies.join(", ")}: hay movimientos sin fecha que no se pueden asignar a un año.</p>}
            {periodNotice("Año", "year", yearlyTotals.partial)}
            <BalanceSummary data={balanceData} />
          </section>

          <section aria-labelledby="resumen-cuentas" className="min-w-0 space-y-5">
            <h2 id="resumen-cuentas" className="tri-section-heading">03 — Cuentas y próximos hitos</h2>
            <AccountsSummaryWidget accounts={dashboardAccounts} />
            {unknownAccounts.some((account) => account.impacts_balance && account.type !== "investment") && <p role="status" className="text-sm text-muted-foreground">Saldo desconocido: {unknownAccounts.filter((account) => account.impacts_balance && account.type !== "investment").map((account) => `${account.name} (${account.currency})`).join(", ")}.</p>}
            <UpcomingMilestones milestones={upcomingMilestones} today={todayDateOnly} />
          </section>
        </div>

        <section aria-labelledby="resumen-cotizaciones" className="space-y-5">
          <h2 id="resumen-cotizaciones" className="tri-section-heading">04 — Cotizaciones</h2>
          <Suspense fallback={<div className="grid items-start gap-6 xl:grid-cols-2"><Card className="h-64 animate-pulse bg-muted/30" /><Card className="h-64 animate-pulse bg-muted/30" /></div>}>
            <MarketSection
              exchangeRates={investmentOverview.exchangeRates}
              exchangeHistory={marketHistoryResult.success ? marketHistoryResult.data.exchangeRates : []}
              cryptoPrices={marketHistoryResult.success ? marketHistoryResult.data.cryptoPrices : []}
              cryptoLatestTimestamp={marketHistoryResult.success ? marketHistoryResult.data.cryptoLatestTimestamp : null}
              cryptoSparklineFallback={marketHistoryResult.success ? marketHistoryResult.data.cryptoSparklines : {}}
              providerExchangeSparklines={marketHistoryResult.success ? marketHistoryResult.data.providerExchangeSparklines ?? {} : {}}
              providerCryptoSparklines={marketHistoryResult.success ? marketHistoryResult.data.providerCryptoSparklines ?? {} : {}}
              trackedCryptosSetting={trackedCryptosSetting}
              customCryptosSetting={customCryptosSetting}
              refreshInterval={refreshInterval}
              userTimezone={userTimezone}
            />
          </Suspense>
        </section>
      </div>
    </div>
  )
}
