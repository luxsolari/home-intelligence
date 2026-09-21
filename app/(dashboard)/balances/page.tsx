import { Header } from "@/components/layout/header"
import { getMonthlyBalanceByYear } from "@/lib/actions/balance"
import { getCumulativeBalance } from "@/lib/actions/transactions"
import { getHouseholdTimezone } from "@/lib/actions/settings"
import { getDatePartsInTZ } from "@/lib/date-utils"
import { getAccountMonthlyBreakdown } from "@/lib/actions/accounts"
import { getAnnualBalanceComparison } from "@/lib/actions/balance"
import { MonthlyBalanceTable } from "@/components/balance/monthly-balance-table"
import { AccountMonthlyBreakdown } from "@/components/balance/account-monthly-breakdown"
import { AnnualBalanceTable } from "@/components/balance/annual-balance-table"
import { BalanceTabs } from "@/components/balance/balance-tabs"
import { YearSelector } from "@/components/balance/year-selector"
import { Card } from "@/components/ui/card"
import { AlertCircle, RefreshCw } from "lucide-react"
import Link from "next/link"

interface PageProps {
  searchParams: Promise<{ tab?: string; year?: string }>
}

export default async function BalancesPage({ searchParams }: PageProps) {
  const params = await searchParams
  const tab = params.tab === "anual" ? "anual" : "mensual"
  // El año del hogar, no el del servidor. Ver TD-003.
  const currentYear = getDatePartsInTZ(new Date(), await getHouseholdTimezone()).year
  const selectedYear = params.year ? Number.parseInt(params.year, 10) : currentYear

  if (tab === "anual") {
    const yearsToCompare = [currentYear - 2, currentYear - 1, currentYear]
    const result = await getAnnualBalanceComparison(yearsToCompare)

    return (
      <div className="flex flex-col">
        <Header title="Balances" subtitle="Comparativa de gastos e ingresos" />

        <div className="mx-auto w-full max-w-[1500px] space-y-8 p-4 sm:p-6 lg:p-8">
          <BalanceTabs activeTab="anual" year={selectedYear} />

          {!result.success || !result.data ? (
            <Card className="border-destructive bg-card p-6">
              <div className="flex items-center gap-3">
                <AlertCircle className="h-5 w-5 text-destructive" />
                <p className="text-foreground">Error al cargar los datos: {result.error}</p>
              </div>
            </Card>
          ) : (
            <>
              <h2 className="tri-section-heading">01 — Comparativa anual</h2>
              <div className="grid gap-4 md:grid-cols-3">
                {result.data.years
                  .sort((a, b) => b.year - a.year)
                  .map((yearData) => {
                    const balanceArs = yearData.totals.balance.ars
                    const isPositive = balanceArs >= 0
                    const effectiveExpensesArs =
                      yearData.totals.expenses.ars + (yearData.totals.deductingTransfers?.ars || 0)
                    const savingsRate =
                      yearData.totals.income.ars > 0
                        ? ((yearData.totals.income.ars - effectiveExpensesArs) / yearData.totals.income.ars) * 100
                        : 0

                    return (
                      <Card key={yearData.year} className={`p-6 ${yearData.year === currentYear ? "border-primary" : ""}`}>
                        <div className="space-y-2">
                          <p className="font-display text-xl font-bold">{yearData.year}</p>
                          <div className="space-y-1">
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">Ingresos</span>
                              <span className="privacy-sensitive font-mono text-foreground">
                                {new Intl.NumberFormat("es-AR", {
                                  style: "currency",
                                  currency: "ARS",
                                  notation: "compact",
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                }).format(yearData.totals.income.ars)}
                              </span>
                            </div>
                            <div className="flex justify-between text-sm">
                              <span className="text-muted-foreground">Gastos</span>
                              <span className="privacy-sensitive font-mono text-expense">
                                {new Intl.NumberFormat("es-AR", {
                                  style: "currency",
                                  currency: "ARS",
                                  notation: "compact",
                                  minimumFractionDigits: 2,
                                  maximumFractionDigits: 2,
                                }).format(effectiveExpensesArs)}
                              </span>
                            </div>
                            <div className="border-t border-border pt-1">
                              <div className="flex justify-between font-medium">
                                <span>Balance</span>
                                <span className={`privacy-sensitive font-mono font-bold ${isPositive ? "text-foreground" : "text-destructive"}`}>
                                  {new Intl.NumberFormat("es-AR", {
                                    style: "currency",
                                    currency: "ARS",
                                    notation: "compact",
                                    minimumFractionDigits: 2,
                                    maximumFractionDigits: 2,
                                  }).format(balanceArs)}
                                </span>
                              </div>
                            </div>
                            <div className="flex justify-between text-xs">
                              <span className="text-muted-foreground">Tasa de ahorro</span>
                              <span className={`privacy-sensitive font-mono ${savingsRate >= 0 ? "text-foreground" : "text-destructive"}`}>
                                {savingsRate.toFixed(2)}%
                              </span>
                            </div>
                          </div>
                        </div>
                      </Card>
                    )
                  })}
              </div>
              <h2 className="tri-section-heading">02 — Desglose por categoría</h2>
              <AnnualBalanceTable years={result.data.years} categories={result.data.categories} />
            </>
          )}
        </div>
      </div>
    )
  }

  // Tab: mensual
  const [result, carryInResult, accountBreakdown] = await Promise.all([
    getMonthlyBalanceByYear(selectedYear),
    getCumulativeBalance({ upToDate: `${selectedYear}-01-01` }),
    getAccountMonthlyBreakdown(selectedYear),
  ])

  return (
    <div className="flex flex-col">
      <Header title="Balances" subtitle="Vista detallada de gastos e ingresos por mes" />

      <div className="mx-auto w-full max-w-[1500px] space-y-8 p-4 sm:p-6 lg:p-8">
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <BalanceTabs activeTab="mensual" year={selectedYear} />
          <div className="flex items-center gap-3">
            <span className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">Año</span>
            <YearSelector selectedYear={selectedYear} />
          </div>
        </div>

        {!result.success || !result.data ? (
          <Card className="border-destructive bg-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <AlertCircle className="h-5 w-5 text-destructive" />
                <p className="text-foreground">{result.error || "Error de conexión"}</p>
              </div>
              <Link
                href={`/balances?tab=mensual&year=${selectedYear}`}
                className="inline-flex items-center gap-2 border border-destructive px-3 py-2 font-mono text-xs uppercase tracking-[0.14em] text-destructive transition-colors hover:bg-destructive hover:text-destructive-foreground"
              >
                <RefreshCw className="h-4 w-4" />
                Reintentar
              </Link>
            </div>
          </Card>
        ) : (
          <>
            {(() => {
              const carryIn = carryInResult.success && carryInResult.data
                ? carryInResult.data.balance
                : { ars: 0, usd_oficial: 0, usd_crypto: 0 }
              return (
                <>
                  <h2 className="tri-section-heading">01 — Evolución mensual</h2>
                  <MonthlyBalanceTable
                    months={result.data!.months}
                    categories={result.data!.categories}
                    year={selectedYear}
                    carryInBalance={carryIn}
                  />
                  {accountBreakdown.success && accountBreakdown.accounts.length > 0 && (
                    <section className="space-y-5" aria-labelledby="balance-cuentas">
                      <h2 id="balance-cuentas" className="tri-section-heading">02 — Cuentas</h2>
                      <AccountMonthlyBreakdown
                        year={selectedYear}
                        accounts={accountBreakdown.accounts}
                        monthlyNets={accountBreakdown.monthlyNets}
                      />
                    </section>
                  )}
                </>
              )
            })()}
          </>
        )}
      </div>
    </div>
  )
}
