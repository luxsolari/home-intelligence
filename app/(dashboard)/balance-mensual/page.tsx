import { Header } from "@/components/layout/header"
import { getMonthlyBalanceByYear } from "@/lib/actions/balance"
import { getCumulativeBalance } from "@/lib/actions/transactions"
import { MonthlyBalanceTable } from "@/components/balance/monthly-balance-table"
import { Card } from "@/components/ui/card"
import { YearSelector } from "@/components/balance/year-selector"
import { AlertCircle, RefreshCw } from "lucide-react"
import Link from "next/link"

interface PageProps {
  searchParams: Promise<{ year?: string }>
}

export default async function BalanceMensualPage({ searchParams }: PageProps) {
  const params = await searchParams
  const currentYear = new Date().getFullYear()
  const selectedYear = params.year ? Number.parseInt(params.year, 10) : currentYear

  const [result, carryInResult] = await Promise.all([
    getMonthlyBalanceByYear(selectedYear),
    getCumulativeBalance({ upToDate: `${selectedYear}-01-01` }),
  ])

  if (!result.success || !result.data) {
    return (
      <div className="flex flex-col">
        <Header title="Balance Mensual" subtitle="Vista detallada de gastos e ingresos por mes" />
        <div className="p-6">
          <Card className="border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
                <p className="text-red-900 dark:text-red-100">{result.error || "Error de conexion"}</p>
              </div>
              <Link
                href={`/balance-mensual?year=${selectedYear}`}
                className="inline-flex items-center gap-2 rounded-md bg-red-100 px-3 py-1.5 text-sm font-medium text-red-800 transition-colors hover:bg-red-200 dark:bg-red-900 dark:text-red-200 dark:hover:bg-red-800"
              >
                <RefreshCw className="h-4 w-4" />
                Reintentar
              </Link>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  const { months, categories } = result.data

  const carryIn = carryInResult.success && carryInResult.data
    ? carryInResult.data.balance
    : { ars: 0, usd_oficial: 0, usd_crypto: 0 }

  return (
    <div className="flex flex-col">
      <Header title="Balance Mensual" subtitle="Vista detallada de gastos e ingresos por mes" />

      <div className="space-y-6 p-6">
        <div className="flex items-center justify-end">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-muted-foreground">Ano:</span>
            <YearSelector selectedYear={selectedYear} />
          </div>
        </div>

        <MonthlyBalanceTable months={months} categories={categories} year={selectedYear} carryInBalance={carryIn} />
      </div>
    </div>
  )
}
