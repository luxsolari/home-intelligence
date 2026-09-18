"use client"

import { useState } from "react"
import type { CSSProperties } from "react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Receipt, ArrowRight } from "lucide-react"
import { Button } from "@/components/ui/button"
import Link from "next/link"
import { cn, getCategoryBadgeStyle, getUserBadgeStyle } from "@/lib/utils"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { useTimeFormat } from "@/components/providers/time-format-context"
import { TransactionDetailsModal } from "@/components/transactions/transaction-details-modal"
import type { Transaction as BaseTransaction } from "@/lib/types"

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
  date: string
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
                onClick={() => handleOpenTransactionDetails(transaction.id)}
              >
                <div className="flex min-w-0 items-center gap-3">
                  <div className="flex min-w-0 flex-col">
                    <span className="truncate text-sm font-medium">{transaction.description}</span>
                    <div className="flex items-center gap-2">
                      <Badge className={cn("max-w-[160px] text-xs font-normal", getCategoryBadgeStyle())}>
                        <span className="truncate">{transaction.category}</span>
                      </Badge>
                      <span className="text-xs text-muted-foreground">{formatDateTimeInTZ(transaction.date, timezone, { includeYear: false, timeFormat })}</span>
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

      <TransactionDetailsModal
        transaction={selectedTransaction}
        open={!!selectedTransaction}
        onOpenChange={(open) => !open && setSelectedTransaction(null)}
      />
    </Card>
  )
}
