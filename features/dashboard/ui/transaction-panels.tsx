"use client"

import { Suspense, lazy, useLayoutEffect, useRef, useState, type CSSProperties } from "react"
import Link from "next/link"
import { Receipt, ArrowRight, Trophy } from "lucide-react"
import { useTimezone, useTimeFormat } from "@/components/providers/preferences"
import { Badge, Card, CardContent, CardHeader, CardTitle } from "@/components/ui/display"
import { Button } from "@/components/ui/form-basics"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import type { Transaction as BaseTransaction } from "@/lib/types"
import { cn, getCategoryBadgeStyle, getUserBadgeStyle } from "@/lib/utils"

const loadTransactionDetailsModal = () =>
  import("@/features/transactions/ui/transaction-details-modal").then((mod) => ({ default: mod.TransactionDetailsModal }))
const TransactionDetailsModal = lazy(loadTransactionDetailsModal)

type TransactionWithCategory = BaseTransaction & {
  category: { id: string; name: string; type: string; color: string; icon: string } | null
  creator: { full_name: string; avatar_color: string } | null
  updater: { full_name: string; avatar_color: string } | null
}

interface Transaction {
  id: string
  description: string
  category: string
  amount: number
  type: "expense" | "income" | "transfer"
  date: string | null
  creator?: { full_name: string; avatar_color: string } | null
}

interface RecentTransactionsProps {
  transactions: Transaction[]
}

export function RecentTransactions({ transactions }: RecentTransactionsProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  const [selectedTransaction, setSelectedTransaction] = useState<TransactionWithCategory | null>(null)

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  const getTypeColor = (type: string) => {
    switch (type) {
      case "income":
        return "text-income"
      case "expense":
        return "text-expense"
      case "transfer":
        return "text-transfer"
      default:
        return "text-foreground"
    }
  }

  const getTypePrefix = (type: string) => {
    switch (type) {
      case "income":
        return "+"
      case "expense":
        return "-"
      default:
        return ""
    }
  }

  const handleOpenTransactionDetails = async (transactionId: string) => {
    void loadTransactionDetailsModal()
    try {
      const response = await fetch(`/api/transactions/${transactionId}`, {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      })

      const payload = await response.json().catch(() => null)
      if (!response.ok || !payload?.success || !payload?.data) return

      setSelectedTransaction(payload.data as TransactionWithCategory)
    } catch {
      // Keep card interaction resilient if the detail request fails.
    }
  }

  return (
    <Card className="border border-border flex flex-col">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <div className="flex items-center gap-2">
          <Receipt className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="font-display text-base font-bold">Últimas Transacciones</CardTitle>
        </div>
        <Button variant="ghost" size="sm" className="text-xs" asChild>
          <Link href="/transacciones">
            Ver todas
            <ArrowRight className="ml-1 h-3 w-3" />
          </Link>
        </Button>
      </CardHeader>
      <CardContent className="pt-0 flex flex-col flex-1">
        {transactions.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No hay transacciones recientes</p>
        ) : (
          <div className="divide-y divide-border/60">
            {transactions.map((transaction) => (
              <div
                key={transaction.id}
                className="flex cursor-pointer items-center justify-between gap-3 py-3 transition-colors hover:bg-muted/30"
                onPointerEnter={() => void loadTransactionDetailsModal()}
                onClick={() => handleOpenTransactionDetails(transaction.id)}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{transaction.description}</span>
                    <div className="flex items-center gap-2">
                      <Badge className={cn("max-w-[160px] text-xs font-normal", getCategoryBadgeStyle())}>
                        <span className="truncate">{transaction.category}</span>
                      </Badge>
                      <span className="text-xs text-muted-foreground">{transaction.date ? formatDateTimeInTZ(transaction.date, timezone, { includeYear: false, timeFormat }) : "Sin fecha"}</span>
                      {transaction.creator && (
                        <Badge
                          variant="outline"
                          className="text-[10px] h-5 font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                          style={getUserBadgeStyle(transaction.creator.avatar_color) as CSSProperties}
                        >
                          {transaction.creator.full_name}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                <span className={cn("privacy-sensitive font-mono text-sm font-medium", getTypeColor(transaction.type))}>
                  {getTypePrefix(transaction.type)}
                  {formatCurrency(Math.abs(transaction.amount))}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      {selectedTransaction && (
        <Suspense fallback={null}>
          <TransactionDetailsModal
            transaction={selectedTransaction}
            open
            onOpenChange={(open) => !open && setSelectedTransaction(null)}
          />
        </Suspense>
      )}
    </Card>
  )
}

interface TopTransactionsProps {
  initialTransactions: Transaction[]
  initialScope?: "all" | "month"
  referenceDate: string
  initialLoadError?: boolean
}

type TopTransactionsApiResponse = {
  success: boolean
  transactions: Transaction[]
  error?: string
}

export function TopTransactions({ initialTransactions, initialScope = "month", referenceDate, initialLoadError = false }: TopTransactionsProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  const [scope, setScope] = useState<"all" | "month">(initialScope)
  const [transactions, setTransactions] = useState<Transaction[]>(initialTransactions)
  const [snapshot, setSnapshot] = useState({ initialTransactions, referenceDate, initialScope, initialLoadError })
  const [loadError, setLoadError] = useState(initialLoadError)
  const [isPending, setIsPending] = useState(false)
  const [selectedTransaction, setSelectedTransaction] = useState<TransactionWithCategory | null>(null)
  const request = useRef<AbortController | null>(null)

  if (snapshot.initialTransactions !== initialTransactions || snapshot.referenceDate !== referenceDate || snapshot.initialScope !== initialScope || snapshot.initialLoadError !== initialLoadError) {
    setSnapshot({ initialTransactions, referenceDate, initialScope, initialLoadError })
    if (scope === initialScope) {
      setTransactions(initialTransactions)
      setLoadError(initialLoadError)
    }
    setIsPending(false)
  }

  useLayoutEffect(() => () => {
    request.current?.abort()
    request.current = null
  }, [initialTransactions, referenceDate, initialScope])

  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  const getTypeColor = (type: string) => {
    switch (type) {
      case "income":
        return "text-income"
      case "expense":
        return "text-expense"
      case "transfer":
        return "text-transfer"
      default:
        return "text-foreground"
    }
  }

  const getTypeLabel = (type: string) => {
    switch (type) {
      case "income":
        return "Ingreso"
      case "expense":
        return "Gasto"
      case "transfer":
        return "Transferencia"
      default:
        return "Otro"
    }
  }

  const handleScopeChange = (nextScope: "all" | "month") => {
    if (nextScope === scope || isPending) return

    setLoadError(false)
    setIsPending(true)
    const controller = new AbortController()
    request.current = controller
    void (async () => {
      try {
        const response = await fetch(`/api/dashboard/top-transactions?scope=${nextScope}&referenceDate=${encodeURIComponent(referenceDate)}`, {
          method: "GET",
          cache: "no-store",
          headers: { Accept: "application/json" },
          signal: controller.signal,
        })

        const payload = (await response.json().catch(() => null)) as TopTransactionsApiResponse | null
        if (request.current !== controller) return
        if (!response.ok || !payload?.success || !Array.isArray(payload.transactions)) {
          setLoadError(true)
          return
        }

        setScope(nextScope)
        setTransactions(payload.transactions)
      } catch {
        if (request.current === controller) setLoadError(true)
      } finally {
        if (request.current === controller) {
          request.current = null
          setIsPending(false)
        }
      }
    })()
  }

  const handleOpenTransactionDetails = async (transactionId: string) => {
    void loadTransactionDetailsModal()
    try {
      const response = await fetch(`/api/transactions/${transactionId}`, {
        method: "GET",
        cache: "no-store",
        headers: { Accept: "application/json" },
      })

      const payload = await response.json().catch(() => null)
      if (!response.ok || !payload?.success || !payload?.data) return

      setSelectedTransaction(payload.data as TransactionWithCategory)
    } catch {
      // Keep card interaction resilient if the detail request fails.
    }
  }

  return (
    <Card className="border border-border">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <div className="flex items-center gap-2">
          <Trophy className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="font-display text-base font-bold">Top 5 Transacciones</CardTitle>
        </div>
        <div className="flex items-center gap-2">
          <div className="inline-flex items-center border border-border p-0.5">
            <Button pending={isPending}
              type="button"
              variant={scope === "all" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2 text-[11px]"
              onClick={() => handleScopeChange("all")}
              disabled={isPending}
            >
              Histórico
            </Button>
            <Button pending={isPending}
              type="button"
              variant={scope === "month" ? "secondary" : "ghost"}
              size="sm"
              className="h-7 px-2 text-[11px]"
              onClick={() => handleScopeChange("month")}
              disabled={isPending}
            >
              Mes actual
            </Button>
          </div>
          <Button variant="ghost" size="sm" className="text-xs" asChild>
            <Link href="/transacciones">
              Ver todas
              <ArrowRight className="ml-1 h-3 w-3" />
            </Link>
          </Button>
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        {loadError && <p role="alert" className="text-sm text-destructive">No se pudieron cargar las transacciones. Intentá nuevamente.</p>}
        {transactions.length === 0 && !loadError ? (
          <p className="py-8 text-center text-sm text-muted-foreground">No hay transacciones para mostrar</p>
        ) : (
          <div className="divide-y divide-border/60">
            {transactions.map((transaction, index) => (
              <div
                key={transaction.id}
                className="flex cursor-pointer items-center justify-between gap-3 py-3 transition-colors hover:bg-muted/30"
                onPointerEnter={() => void loadTransactionDetailsModal()}
                onClick={() => handleOpenTransactionDetails(transaction.id)}
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="font-mono text-xs text-muted-foreground">#{index + 1}</span>
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{transaction.description}</span>
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className={cn("max-w-[160px] text-xs font-normal", getCategoryBadgeStyle())}><span className="truncate">{transaction.category}</span></Badge>
                      <Badge variant="outline" className={cn("text-xs", getTypeColor(transaction.type))}>
                        {getTypeLabel(transaction.type)}
                      </Badge>
                      <span className="text-xs text-muted-foreground">
                        {transaction.date ? formatDateTimeInTZ(transaction.date, timezone, { includeYear: false, timeFormat }) : "Sin fecha"}
                      </span>
                      {transaction.creator && (
                        <Badge
                          variant="outline"
                          className="h-5 bg-[var(--user-badge-bg-light)] text-[10px] font-medium text-[var(--user-badge-text-light)] border-[var(--user-badge-border-light)] dark:bg-[var(--user-badge-bg-dark)] dark:text-[var(--user-badge-text-dark)] dark:border-[var(--user-badge-border-dark)]"
                          style={getUserBadgeStyle(transaction.creator.avatar_color) as CSSProperties}
                        >
                          {transaction.creator.full_name}
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                <span className={cn("privacy-sensitive shrink-0 font-mono text-sm font-medium", getTypeColor(transaction.type))}>
                  {formatCurrency(Math.abs(transaction.amount))}
                </span>
              </div>
            ))}
          </div>
        )}
      </CardContent>

      {selectedTransaction && (
        <Suspense fallback={null}>
          <TransactionDetailsModal
            transaction={selectedTransaction}
            open
            onOpenChange={(open) => !open && setSelectedTransaction(null)}
          />
        </Suspense>
      )}
    </Card>
  )
}
