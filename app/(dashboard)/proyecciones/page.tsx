import { Suspense } from "react"
import { Header } from "@/components/layout/header"
import { getProjectedTransactions } from "@/lib/actions/projected-transactions"
import { getCategories } from "@/lib/actions/categories"
import { getAccounts } from "@/lib/actions/accounts"
import { getLatestExchangeRates } from "@/lib/actions/exchange-rates"
import { getHouseholdTimezone } from "@/lib/actions/settings"
import { getDatePartsInTZ } from "@/lib/date-utils"
import { ProjectedMonthSelector } from "@/components/proyecciones/projected-month-selector"
import { ProjectedKpiCards } from "@/components/proyecciones/projected-kpi-cards"
import { ProjectedTransactionsTable } from "@/components/proyecciones/projected-transactions-table"
import { ProjectedTransactionFormButton } from "@/components/proyecciones/projected-transaction-form-button"

interface PageProps {
  searchParams: Promise<{ month?: string; year?: string }>
}

export default async function ProyeccionesPage({ searchParams }: PageProps) {
  const params = await searchParams
  // El mes "actual" es el del hogar, no el del servidor: en UTC las últimas
  // tres horas de cada mes ya pertenecen al siguiente. Ver TD-003.
  const today = getDatePartsInTZ(new Date(), await getHouseholdTimezone())
  const isDecember = today.month === 12

  // Por defecto: el mes siguiente al actual
  const defaultMonth = isDecember ? 1 : today.month + 1
  const defaultYear = isDecember ? today.year + 1 : today.year

  const month = params.month ? Number.parseInt(params.month, 10) : defaultMonth
  const year = params.year ? Number.parseInt(params.year, 10) : defaultYear

  const [transactions, categories, accountsResult, exchangeRatesResult] = await Promise.all([
    getProjectedTransactions(month, year),
    getCategories(),
    getAccounts(),
    getLatestExchangeRates(),
  ])
  const accounts = accountsResult.data ?? []
  const exchangeRates = exchangeRatesResult.data ?? []

  return (
    <div className="flex flex-col">
      <Header title="Proyecciones" subtitle="Planificá tus transacciones futuras" />

      <div className="mx-auto w-full max-w-[1500px] space-y-10 p-4 sm:p-6 lg:p-8">
        <section aria-labelledby="proyecciones-periodo" className="space-y-5">
          <h2 id="proyecciones-periodo" className="tri-section-heading">01 — Período y escenario</h2>
          <Suspense fallback={null}>
            <ProjectedMonthSelector month={month} year={year} unconfirmedCount={transactions.length} />
          </Suspense>
          <ProjectedKpiCards transactions={transactions} accounts={accounts} />
        </section>

        <section aria-labelledby="proyecciones-registro" className="space-y-5">
          <h2 id="proyecciones-registro" className="tri-section-heading">02 — Operaciones previstas</h2>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
              {transactions.length} proyección{transactions.length !== 1 ? "es" : ""}
            </p>
            <ProjectedTransactionFormButton
              categories={categories}
              accounts={accounts}
              exchangeRates={exchangeRates}
            />
          </div>
          <ProjectedTransactionsTable transactions={transactions} categories={categories} accounts={accounts} exchangeRates={exchangeRates} />
        </section>
      </div>
    </div>
  )
}
