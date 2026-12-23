import { Suspense } from "react"
import { Header } from "@/components/layout/navigation"
import { getProjectedTransactions } from "@/features/projections/actions"
import { getCategories } from "@/features/transactions/categories"
import { getAccounts } from "@/features/accounts/actions"
import { getLatestExchangeRates } from "@/features/market/actions"
import { getHouseholdTimezone, getPageSize } from "@/features/settings/actions"
import { getDatePartsInTZ } from "@/lib/date-utils"
import { computeProjectedKpis } from "@/features/projections/rules"
import { Pagination } from "@/components/ui/pagination"
import type { Account, Transaction } from "@/lib/types"
import {
  ProjectedTransactionsTable,
  ProjectedMonthSelector,
  ProjectedTransactionFormButton,
} from "@/features/projections/ui/projection-screen"

interface ProjectedKpiCardsProps {
  transactions: Transaction[]
  accounts?: Account[]
}

function formatARS(value: number) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(value)
}

function ProjectedKpiCards({ transactions, accounts = [] }: ProjectedKpiCardsProps) {
  const { totalExpenses, totalIncome, balance, unconfirmedCount } = computeProjectedKpis(transactions, accounts)

  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
      <div className="border border-border bg-card p-4">
        <p className="text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">
          Gastos proyectados
        </p>
        <p className="mt-1 font-mono text-xl font-bold text-expense privacy-sensitive">
          {formatARS(totalExpenses)}
        </p>
      </div>

      <div className="border border-border bg-card p-4">
        <p className="text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">
          Ingresos proyectados
        </p>
        <p className="mt-1 font-mono text-xl font-bold text-income privacy-sensitive">
          {formatARS(totalIncome)}
        </p>
      </div>

      <div className="border border-border bg-card p-4">
        <p className="text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">
          Balance proyectado
        </p>
        <p
          className={`mt-1 font-mono text-xl font-bold privacy-sensitive ${
            balance >= 0 ? "text-income" : "text-expense"
          }`}
        >
          {balance >= 0 ? "+" : ""}
          {formatARS(balance)}
        </p>
      </div>

      <div className="border border-border bg-card p-4">
        <p className="text-[0.65rem] font-bold uppercase tracking-widest text-muted-foreground">
          Sin confirmar
        </p>
        <p className="mt-1 font-mono text-xl font-bold text-foreground">{unconfirmedCount}</p>
        <p className="mt-0.5 text-[0.62rem] text-muted-foreground">
          de {transactions.length} proyecciones
        </p>
      </div>
    </div>
  )
}

interface PageProps {
  searchParams: Promise<{ month?: string; year?: string; page?: string }>
}

export default async function ProyeccionesPage({ searchParams }: PageProps) {
  const params = await searchParams
  // Use the household month; UTC can reach the next month three hours early.
  const [householdTimezone, pageSize] = await Promise.all([getHouseholdTimezone(), getPageSize()])
  const today = getDatePartsInTZ(new Date(), householdTimezone)
  const isDecember = today.month === 12

  // Default to the next household month.
  const defaultMonth = isDecember ? 1 : today.month + 1
  const defaultYear = isDecember ? today.year + 1 : today.year

  const month = params.month ? Number.parseInt(params.month, 10) : defaultMonth
  const year = params.year ? Number.parseInt(params.year, 10) : defaultYear
  const requestedPage = params.page && /^\d+$/.test(params.page) ? Number.parseInt(params.page, 10) : 1

  const [projectedResult, categories, accountsResult, exchangeRatesResult] = await Promise.all([
    getProjectedTransactions(month, year, requestedPage, pageSize),
    getCategories(),
    getAccounts(),
    getLatestExchangeRates(),
  ])
  const accounts = accountsResult.data ?? []
  const exchangeRates = exchangeRatesResult.data ?? []
  const totalCount = projectedResult.totalCount
  const totalPages = Math.max(1, Math.ceil(totalCount / projectedResult.pageSize))
  const baseHref = `/proyecciones?${new URLSearchParams({ month: String(month), year: String(year) }).toString()}`
  const paginationControls = projectedResult.success ? (
    <Pagination
      page={projectedResult.page}
      totalPages={totalPages}
      totalCount={totalCount}
      pageSize={projectedResult.pageSize}
      itemLabels={{ singular: "proyección", plural: "proyecciones" }}
      label="Páginas de proyecciones"
      baseHref={baseHref}
    />
  ) : null

  return (
    <div className="flex flex-col">
      <Header title="Proyecciones" subtitle="Planificá tus transacciones futuras" />

      <div className="mx-auto w-full max-w-[1500px] space-y-10 p-4 sm:p-6 lg:p-8">
        <section aria-labelledby="proyecciones-periodo" className="space-y-5">
          <h2 id="proyecciones-periodo" className="tri-section-heading">01 — Período y escenario</h2>
          <Suspense fallback={null}>
            <ProjectedMonthSelector month={month} year={year} unconfirmedCount={totalCount} />
          </Suspense>
          <ProjectedKpiCards transactions={projectedResult.summary} accounts={accounts} />
        </section>

        <section aria-labelledby="proyecciones-registro" className="space-y-5">
          <h2 id="proyecciones-registro" className="tri-section-heading">02 — Operaciones previstas</h2>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
              {totalCount} proyecci{totalCount === 1 ? "ón" : "ones"}
            </p>
            <ProjectedTransactionFormButton
              categories={categories}
              accounts={accounts}
              exchangeRates={exchangeRates}
            />
          </div>
          {!projectedResult.success && <p role="alert" className="border border-destructive p-4 text-sm text-destructive">{projectedResult.error ?? "No se pudieron cargar las proyecciones. Actualizá la página para intentar de nuevo."}</p>}
          {paginationControls}
          <ProjectedTransactionsTable transactions={projectedResult.transactions} categories={categories} accounts={accounts} exchangeRates={exchangeRates} />
          {paginationControls}
        </section>
      </div>
    </div>
  )
}
