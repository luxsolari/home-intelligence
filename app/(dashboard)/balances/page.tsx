import { Header } from "@/components/layout/navigation"
import { getBalancePageSnapshot } from "@/lib/balance-page"
import { getDataScope, getHouseholdTimezone } from "@/features/settings/actions"
import { getDatePartsInTZ } from "@/lib/date-utils"
import {
  AccountMonthlyBreakdown,
  AnnualBalanceTable,
  BalanceTabs,
  MonthlyBalanceTable,
  YearSelector,
} from "@/features/balances/ui"
import { Card } from "@/components/ui/display"
import { AlertCircle, RefreshCw } from "lucide-react"
import Link from "next/link"

function UndatedReportNotice({ flags }: { flags: { ars: boolean; usd_oficial: boolean; usd_crypto: boolean } }) {
  const currencies = [flags.ars && "ARS", flags.usd_oficial && "USD Oficial", flags.usd_crypto && "USD Crypto"].filter(Boolean)
  if (currencies.length === 0) return null
  return <p role="status" className="text-sm text-muted-foreground">Los importes por período pueden ser parciales en {currencies.join(", ")}: hay movimientos sin fecha que no se pueden asignar a un mes o año. Se muestran los movimientos con fecha.</p>
}

interface PageProps {
  searchParams: Promise<{ tab?: string; year?: string }>
}

export default async function BalancesPage({ searchParams }: PageProps) {
  const params = await searchParams
  const tab = params.tab === "anual" ? "anual" : "mensual"
  // Use the household year, not the server year. See TD-003.
  const [timezone, dataScope] = await Promise.all([getHouseholdTimezone(), getDataScope()])
  const currentYear = getDatePartsInTZ(new Date(), timezone).year
  const selectedYear = params.year ? Number.parseInt(params.year, 10) : currentYear

  if (tab === "anual") {
    const result = await getBalancePageSnapshot(currentYear, 1)
      .then((data) => ({ success: true as const, data }))
      .catch(() => ({ success: false as const, data: null }))

    return (
      <div className="flex flex-col">
        <Header title="Balances" subtitle="Comparativa de gastos e ingresos" />

        <div className="mx-auto w-full max-w-[1500px] space-y-8 p-4 sm:p-6 lg:p-8">
          <BalanceTabs activeTab="anual" year={selectedYear} />
          {dataScope === "mine" && <p className="text-sm text-muted-foreground">Estos balances incluyen todos los movimientos de tus cuentas, aunque los haya registrado otra persona.</p>}

          {!result.success || !result.data ? (
            <Card className="border-destructive bg-card p-6">
              <div className="flex items-center gap-3">
                <AlertCircle className="h-5 w-5 text-destructive" />
                <p className="text-foreground">No se pudieron calcular los saldos. Reintentá para actualizar los datos.</p>
              </div>
            </Card>
          ) : (
            <>
              <UndatedReportNotice flags={result.data.undatedReportActivity} />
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
              <AnnualBalanceTable years={result.data.years} categories={[...result.data.categories].sort((a, b) => a.sort_order - b.sort_order)} />
            </>
          )}
        </div>
      </div>
    )
  }

  const result = await getBalancePageSnapshot(selectedYear, 1)
    .then((data) => ({ success: true as const, data }))
    .catch(() => ({ success: false as const, data: null }))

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

        {dataScope === "mine" && <p className="text-sm text-muted-foreground">Estos balances incluyen todos los movimientos de tus cuentas, aunque los haya registrado otra persona.</p>}

        {!result.success || !result.data ? (
          <Card className="border-destructive bg-card p-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <AlertCircle className="h-5 w-5 text-destructive" />
                <p className="text-foreground">{"No se pudieron calcular los saldos. Reintentá para actualizar los datos."}</p>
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
            <UndatedReportNotice flags={result.data.undatedReportActivity} />
            <h2 className="tri-section-heading">01 — Evolución mensual</h2>
            <MonthlyBalanceTable
              months={result.data.months}
              categories={result.data.categories}
              year={selectedYear}
              monthlyClosings={result.data.monthlyClosings}
            />
            {result.data.accounts.length > 0 && (
              <section className="space-y-5" aria-labelledby="balance-cuentas">
                <h2 id="balance-cuentas" className="tri-section-heading">02 — Cuentas</h2>
                {result.data.accounts.some((account) => result.data.accountBalanceKnown[account.id] !== true) && <p role="status" className="text-sm text-muted-foreground">El desglose por cuenta puede estar incompleto: el saldo es desconocido para {result.data.accounts.filter((account) => result.data.accountBalanceKnown[account.id] !== true).map((account) => `${account.name} (${account.currency})`).join(", ")}. Revisá la fecha inicial y los movimientos sin fecha.</p>}
                <AccountMonthlyBreakdown
                  year={selectedYear}
                  accounts={result.data.accounts}
                  monthlyNets={result.data.monthlyNets}
                />
              </section>
            )}
          </>
        )}
      </div>
    </div>
  )
}
