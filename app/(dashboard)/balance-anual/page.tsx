import { Header } from "@/components/layout/header"
import { getAnnualBalanceComparison } from "@/lib/actions/balance"
import { AnnualBalanceTable } from "@/components/balance/annual-balance-table"
import { Card } from "@/components/ui/card"
import { AlertCircle } from "lucide-react"

export default async function BalanceAnualPage() {
  const currentYear = new Date().getFullYear()

  // Get last 3 years for comparison (like the Google Sheet)
  const yearsToCompare = [currentYear - 2, currentYear - 1, currentYear]

  const result = await getAnnualBalanceComparison(yearsToCompare)

  if (!result.success || !result.data) {
    return (
      <div className="flex flex-col">
        <Header title="Balance Anual" subtitle="Comparativa de gastos e ingresos por año" />
        <div className="p-6">
          <Card className="border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              <p className="text-red-900 dark:text-red-100">Error al cargar los datos: {result.error}</p>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  const { years, categories } = result.data

  return (
    <div className="flex flex-col">
      <Header title="Balance Anual" subtitle="Comparativa de gastos e ingresos por año" />

      <div className="space-y-6 p-6">
        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          {years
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
                <Card key={yearData.year} className="p-6">
                  <div className="space-y-2">
                    <p className="font-serif text-lg font-semibold">{yearData.year}</p>
                    <div className="space-y-1">
                      <div className="flex justify-between text-sm">
                        <span className="text-muted-foreground">Ingresos</span>
                        <span className="privacy-sensitive font-mono text-green-600 dark:text-green-400">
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
                        <span className="privacy-sensitive font-mono text-red-600 dark:text-red-400">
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
                          <span
                            className={`privacy-sensitive font-mono ${isPositive ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
                          >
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
                        <span
                          className={`privacy-sensitive font-mono ${savingsRate >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"}`}
                        >
                          {savingsRate.toFixed(2)}%
                        </span>
                      </div>
                    </div>
                  </div>
                </Card>
              )
            })}
        </div>

        {/* Annual Balance Table */}
        <AnnualBalanceTable years={years} categories={categories} />
      </div>
    </div>
  )
}
