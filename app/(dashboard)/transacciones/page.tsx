import { Suspense } from "react"
import { Header } from "@/components/layout/header"
import { TransactionsTable } from "@/components/transactions/transactions-table"
import { TransactionsFilters } from "@/components/transactions/transactions-filters"
import { TransactionFormButton } from "@/components/transactions/transaction-form-button"
import { getTransactions } from "@/lib/actions/transactions"
import { getCategories } from "@/lib/actions/categories"
import { getAllProfiles } from "@/lib/actions/profiles"
import { getAccounts } from "@/lib/actions/accounts"
import { getSetting } from "@/lib/actions/settings"
import { getLatestExchangeRates } from "@/lib/actions/exchange-rates"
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
  }>
}

const DEFAULT_LARGE_AMOUNT_THRESHOLD = 100000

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

  const [transactions, categories, profiles, accountsResult, largeAmountThresholdSetting, exchangeRatesResult] = await Promise.all([
    getTransactions({ year, month, type, categoryId, createdBy, updatedBy, accountId, dateFrom, dateTo, includeProjected: showProjected }),
    getCategories(),
    getAllProfiles(),
    getAccounts(),
    getSetting("large_amount_threshold"),
    getLatestExchangeRates(),
  ])
  const accounts = accountsResult.data ?? []
  const exchangeRates = exchangeRatesResult.data ?? []

  const largeAmountThreshold = largeAmountThresholdSetting
    ? Number.parseInt(largeAmountThresholdSetting)
    : DEFAULT_LARGE_AMOUNT_THRESHOLD

  return (
    <div className="flex flex-col">
      <Header title="Transacciones" subtitle="Gestión de gastos, ingresos y transferencias" />

      <div className="space-y-6 p-6">
        {/* Actions Bar */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <Suspense fallback={<div className="h-9 flex-1 animate-pulse rounded bg-muted" />}>
            <TransactionsFilters categories={categories} profiles={profiles} accounts={accounts} showProjected={showProjected} />
          </Suspense>
          <TransactionFormButton categories={categories} accounts={accounts} exchangeRates={exchangeRates} />
        </div>

        {/* Transactions Table */}
        <TransactionsTable transactions={transactions} categories={categories} accounts={accounts} largeAmountThreshold={largeAmountThreshold} exchangeRates={exchangeRates} />
      </div>
    </div>
  )
}
