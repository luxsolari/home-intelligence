import { Suspense } from "react"
import { Header } from "@/components/layout/header"
import { TransactionsTable } from "@/components/transactions/transactions-table"
import { TransactionsFilters } from "@/components/transactions/transactions-filters"
import { TransactionFormButton } from "@/components/transactions/transaction-form-button"
import { getTransactions } from "@/lib/actions/transaction-queries"
import { getLargeAmountThreshold } from "@/lib/actions/transaction-reports"
import { getCategories } from "@/lib/actions/categories"
import { getAllProfiles } from "@/lib/actions/profiles"
import { getAccounts, getDayEndBalances } from "@/lib/actions/accounts"
import { getLatestExchangeRates } from "@/lib/actions/exchange-rates"
import { normalizeSearchParam } from "@/lib/transaction-search"
import type { TransactionType } from "@/lib/types"

interface PageProps {
  searchParams: Promise<{
    year?: string
    month?: string
    type?: string
    category?: string
    createdBy?: string
    updatedBy?: string
    account?: string
    dateFrom?: string
    dateTo?: string
    showProjected?: string
    q?: string
  }>
}

export default async function TransaccionesPage({ searchParams }: PageProps) {
  const params = await searchParams
  const year = params.year ? Number.parseInt(params.year) : new Date().getFullYear()
  const month = params.month ? Number.parseInt(params.month) : undefined
  const type = params.type as TransactionType | undefined
  const categoryId = params.category
  const createdBy = params.createdBy
  const updatedBy = params.updatedBy
  const accountId = params.account
  const dateFrom = params.dateFrom
  const dateTo = params.dateTo
  const showProjected = params.showProjected === "true"
  const search = normalizeSearchParam(params.q)

  const [transactions, categories, profiles, accountsResult, largeAmountThreshold, exchangeRatesResult] = await Promise.all([
    getTransactions({ year, month, type, categoryId, createdBy, updatedBy, accountId, dateFrom, dateTo, includeProjected: showProjected, search }),
    getCategories(),
    getAllProfiles(),
    getAccounts(),
    getLargeAmountThreshold(),
    getLatestExchangeRates(),
  ])
  const accounts = accountsResult.data ?? []
  const exchangeRates = exchangeRatesResult.data ?? []

  // El saldo de cierre depende de qué fechas quedaron a la vista, así que se
  // resuelve después de la consulta de transacciones.
  const visibleDates = [...new Set(transactions.map((transaction) => transaction.transaction_date))]
  const dayBalances = await getDayEndBalances({ dates: visibleDates, accountId })

  return (
    <div className="flex flex-col">
      <Header title="Transacciones" subtitle="Gestión de gastos, ingresos y transferencias" />

      <div className="w-full space-y-8 p-4 sm:p-6 lg:p-8">
        <section aria-labelledby="transacciones-filtros" className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
            <h2 id="transacciones-filtros" className="tri-section-heading min-w-0 sm:flex-1">01 — Consulta</h2>
            <TransactionFormButton categories={categories} accounts={accounts} exchangeRates={exchangeRates} />
          </div>
          <Suspense fallback={<div className="h-24 animate-pulse bg-muted" />}>
            <TransactionsFilters
              categories={categories}
              profiles={profiles}
              accounts={accounts}
              showProjected={showProjected}
              resultCount={transactions.length}
            />
          </Suspense>
        </section>

        <section aria-labelledby="transacciones-registro" className="space-y-4">
          <h2 id="transacciones-registro" className="tri-section-heading">02 — Registro</h2>
          <TransactionsTable
            transactions={transactions}
            categories={categories}
            accounts={accounts}
            largeAmountThreshold={largeAmountThreshold}
            exchangeRates={exchangeRates}
            dayBalances={dayBalances.balances}
            hasArs={dayBalances.hasArs}
            hasUsd={dayBalances.hasUsd}
          />
        </section>
      </div>
    </div>
  )
}
