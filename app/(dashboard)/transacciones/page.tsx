import { Suspense } from "react"
import { Header } from "@/components/layout/header"
import { TransactionsTable } from "@/components/transactions/transactions-table"
import { TransactionsFilters } from "@/components/transactions/transactions-filters"
import { TransactionFormButton } from "@/components/transactions/transaction-form-button"
import { getTransactions } from "@/lib/actions/transactions"
import { getCategories } from "@/lib/actions/categories"
import { getAllProfiles } from "@/lib/actions/profiles"
import { getSetting } from "@/lib/actions/settings"
import type { TransactionType } from "@/lib/types"

interface PageProps {
  searchParams: Promise<{
    year?: string
    month?: string
    type?: string
    category?: string
    createdBy?: string
    updatedBy?: string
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
  const dateFrom = params.dateFrom
  const dateTo = params.dateTo
  const showProjected = params.showProjected === "true"

  const [transactions, categories, profiles, largeAmountThresholdSetting] = await Promise.all([
    getTransactions({ year, month, type, categoryId, createdBy, updatedBy, dateFrom, dateTo, includeProjected: showProjected }),
    getCategories(),
    getAllProfiles(),
    getSetting("large_amount_threshold"),
  ])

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
            <TransactionsFilters categories={categories} profiles={profiles} showProjected={showProjected} />
          </Suspense>
          <TransactionFormButton categories={categories} />
        </div>

        {/* Transactions Table */}
        <TransactionsTable transactions={transactions} categories={categories} largeAmountThreshold={largeAmountThreshold} />
      </div>
    </div>
  )
}
