import { Suspense } from "react"
import { Header } from "@/components/layout/header"
import { TransactionsTable } from "@/components/transactions/transactions-table"
import { TransactionsFilters } from "@/components/transactions/transactions-filters"
import { TransactionFormButton } from "@/components/transactions/transaction-form-button"
import { getTransactions } from "@/lib/actions/transactions"
import { getCategories } from "@/lib/actions/categories"
import { getSetting } from "@/lib/actions/settings"
import type { TransactionType } from "@/lib/types"

interface PageProps {
  searchParams: Promise<{
    year?: string
    month?: string
    type?: string
    category?: string
  }>
}

const DEFAULT_LARGE_AMOUNT_THRESHOLD = 100000

export default async function TransaccionesPage({ searchParams }: PageProps) {
  const params = await searchParams
  const year = params.year ? Number.parseInt(params.year) : new Date().getFullYear()
  const month = params.month ? Number.parseInt(params.month) : undefined
  const type = params.type as TransactionType | undefined
  const categoryId = params.category

  const [transactions, categories, largeAmountThresholdSetting] = await Promise.all([
    getTransactions({ year, month, type, categoryId }),
    getCategories(),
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
          <Suspense fallback={<div className="h-9 w-[500px] animate-pulse rounded bg-muted" />}>
            <TransactionsFilters categories={categories} />
          </Suspense>
          <TransactionFormButton categories={categories} />
        </div>

        {/* Transactions Table */}
        <TransactionsTable transactions={transactions} categories={categories} largeAmountThreshold={largeAmountThreshold} />
      </div>
    </div>
  )
}
