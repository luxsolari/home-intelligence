import { Suspense } from "react"
import { Header } from "@/components/layout/navigation"
import { TransactionsTable, TransactionsFilters } from "@/features/transactions/ui/transactions-list"
import { TransactionFormButton } from "@/features/transactions/ui/transaction-form"
import { getTransactions, getLargeAmountThreshold } from "@/features/transactions/queries"
import { getCategories } from "@/features/transactions/categories"
import { getAllProfiles } from "@/features/people/profiles"
import { getAccounts, getDayEndBalances } from "@/features/accounts/actions"
import { getLatestExchangeRates } from "@/features/market/actions"
import { getDataScope, getHouseholdTimezone } from "@/features/settings/actions"
import { getDatePartsInTZ } from "@/lib/date-utils"
import { normalizeSearchParam } from "@/features/transactions/search"
import { encodeTransactionCursor } from "@/lib/transaction-cursor"
import Link from "next/link"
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
    after?: string
    [key: string]: string | string[] | undefined
  }>
}

export default async function TransaccionesPage({ searchParams }: PageProps) {
  const params = await searchParams
  const householdYear = getDatePartsInTZ(new Date(), await getHouseholdTimezone()).year
  const year = params.year ? Number.parseInt(params.year) : householdYear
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

  const [transactionResult, categories, profiles, accountsResult, largeAmountThreshold, exchangeRatesResult, dataScope] = await Promise.all([
    getTransactions({ year, month, type, categoryId, createdBy, updatedBy, accountId, dateFrom, dateTo, includeProjected: showProjected, includeUndated: true, search, after: params.after, limit: 51, throwOnError: true })
      .then((rows) => ({ success: true as const, rows }))
      .catch((error: unknown) => ({ success: false as const, rows: [], invalidCursor: error instanceof Error && error.message === "El cursor de movimientos no es válido" })),
    getCategories(),
    getAllProfiles(),
    getAccounts(),
    getLargeAmountThreshold(),
    getLatestExchangeRates(),
    getDataScope(),
  ])
  const transactions = transactionResult.rows.slice(0, 50)
  const hasNextPage = transactionResult.rows.length > 50
  const nextParams = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (key === "after") continue
    for (const item of Array.isArray(value) ? value : value === undefined ? [] : [value]) nextParams.append(key, item)
  }
  const firstPageUrl = `/transacciones${nextParams.size ? `?${nextParams}` : ""}`
  if (hasNextPage) {
    // Keep a default period stable if the household crosses New Year between pages.
    if (!params.year) nextParams.set("year", String(year))
    nextParams.set("after", encodeTransactionCursor(transactions[transactions.length - 1]))
  }
  const nextPageUrl = `/transacciones?${nextParams.toString()}`
  const accounts = accountsResult.data ?? []
  const exchangeRates = exchangeRatesResult.data ?? []

  // Resolve closing balances after the transaction query identifies visible dates.
  const visibleDates = [...new Set(transactions.map((transaction) => transaction.transaction_date).filter((date): date is string => typeof date === "string" && date.length > 0))]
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
              householdYear={householdYear}
              showProjected={showProjected}
              resultCount={transactions.length}
            />
          </Suspense>
        </section>

        <section aria-labelledby="transacciones-registro" className="space-y-4">
          <h2 id="transacciones-registro" className="tri-section-heading">02 — Registro</h2>
          {dataScope === "mine" && (
            <p className="text-sm text-muted-foreground">La lista muestra los movimientos que registraste. Los saldos incluyen todos los movimientos de tus cuentas.</p>
          )}
          {!transactionResult.success && <p role="alert" className="border border-destructive p-4 text-sm text-destructive">
            {transactionResult.invalidCursor ? <>El cursor de movimientos no es válido. <Link className="underline" href={firstPageUrl}>Volver al inicio conservando los filtros</Link></> : "No se pudieron cargar los movimientos. Actualizá la página para intentar de nuevo."}
          </p>}
          {!dayBalances.success && (
            <p role="alert" className="border border-destructive p-4 text-sm text-destructive">
              No se pudieron calcular los saldos diarios. Actualizá la página para intentar de nuevo.
            </p>
          )}
          {transactionResult.success && <TransactionsTable
            selectionContext={JSON.stringify([dataScope, params])}
            transactions={transactions}
            categories={categories}
            accounts={accounts}
            largeAmountThreshold={largeAmountThreshold}
            exchangeRates={exchangeRates}
            dayBalances={dayBalances.balances}
            hasArs={dayBalances.hasArs}
            hasUsd={dayBalances.hasUsd}
          />}
          {transactionResult.success && (params.after || hasNextPage) && (
            <nav aria-label="Páginas de movimientos" className="flex gap-3 text-sm">
              {params.after && <Link className="border border-border px-4 py-2" href={firstPageUrl}>Volver al inicio</Link>}
              {hasNextPage && <Link className="border border-border px-4 py-2" href={nextPageUrl}>Movimientos anteriores</Link>}
            </nav>
          )}
        </section>
      </div>
    </div>
  )
}
