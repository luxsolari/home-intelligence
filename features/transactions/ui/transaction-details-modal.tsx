"use client"

import Link from "next/link"
import type { CSSProperties } from "react"
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/display"
import { cn, getTransactionTypeBadgeStyle, getUserBadgeStyle, ACCOUNT_TYPE_BADGE_CLASS } from "@/lib/utils"
import { formatDateTimeInTZ, normalizeDateOnly, parseFlexibleDateTime } from "@/lib/date-utils"
import { useTimezone, useTimeFormat } from "@/components/providers/preferences"
import type { Transaction } from "@/lib/types"
import { transactionFxDisplay } from "@/features/transactions/transaction-fx-display"

type TransactionWithCategory = Omit<Transaction, "transaction_date"> & {
  transaction_date: string | null
  category: { id: string; name: string; type: string; color: string; icon: string } | null
  account?: { id: string; name: string; type: string; color: string; currency: string } | null
  destination_account?: { id: string; name: string; type: string; color: string; currency: string } | null
  creator: { full_name: string; avatar_color: string } | null
  updater: { full_name: string; avatar_color: string } | null
}

interface TransactionDetailsModalProps {
  transaction: TransactionWithCategory | null
  open: boolean
  onOpenChange: (open: boolean) => void
  largeAmountThreshold?: number
}

const DEFAULT_LARGE_AMOUNT_THRESHOLD = 100000

export function TransactionDetailsModal({ transaction, open, onOpenChange, largeAmountThreshold = DEFAULT_LARGE_AMOUNT_THRESHOLD }: TransactionDetailsModalProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  if (!transaction) return null

  const normalizedTransactionDate = normalizeDateOnly(transaction.transaction_date)
  const transactionDateTime = normalizedTransactionDate ? transaction.transaction_occurred_at || normalizedTransactionDate : ""
  // `new Date("YYYY-MM-DD")` silently uses UTC midnight. The helper anchors
  // date-only values at local noon while preserving ISO instants.
  const transactionLocalDate = parseFlexibleDateTime(transactionDateTime)
  const createdAtDate = new Date(transaction.created_at)
  const isEarlyRegistration =
    !!transactionLocalDate &&
    !Number.isNaN(createdAtDate.getTime()) &&
    createdAtDate.getTime() < transactionLocalDate.getTime() - 24 * 60 * 60 * 1000

  const displayAmounts = transactionFxDisplay(transaction)
  const formatCurrency = (value: number | null, currency: "ARS" | "USD" = "ARS") => {
    if (value === null) return "Sin valuación"
    if (value === 0) return "-"
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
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
        return type
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-privacy-scope max-w-[90vw] md:max-w-[600px]" overlayClassName="bg-black/45 backdrop-blur-sm">
        <DialogHeader>
          <DialogTitle className="privacy-sensitive font-display text-lg break-words">{transaction.description}</DialogTitle>
          <DialogDescription>
            Detalle financiero, fechas y registro de la transacción.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6">
          {transaction.operation_id && <p className="border p-3 text-sm">Esta transferencia incluye comisiones. <Link className="underline underline-offset-4" href={transaction.account?.type === "investment" ? `/activos/${transaction.account_id}` : transaction.destination_account?.type === "investment" ? `/activos/${transaction.destination_account_id}` : "/activos"}>Revisá o corregí la operación completa en Activos.</Link></p>}
          {/* Type and Category */}
          <div className="flex flex-wrap gap-4">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Tipo</p>
              <Badge variant="outline" className={cn("privacy-sensitive text-sm", getTransactionTypeBadgeStyle(transaction.transaction_type))}>
                {getTypeLabel(transaction.transaction_type)}
              </Badge>
            </div>
            {transaction.category && (
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Categoría</p>
                <Badge variant="outline" className="privacy-sensitive text-sm justify-start">
                  {transaction.category.name}
                </Badge>
              </div>
            )}
            {transaction.account && (
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Cuenta</p>
                <Badge variant="outline" className={cn("privacy-sensitive text-sm", ACCOUNT_TYPE_BADGE_CLASS)}>
                  <span
                    className="mr-1.5 inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: transaction.account.color }}
                  />
                  {transaction.account.name}
                </Badge>
              </div>
            )}
            {transaction.destination_account && (
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Cuenta destino</p>
                <Badge variant="outline" className={cn("privacy-sensitive text-sm", ACCOUNT_TYPE_BADGE_CLASS)}>
                  <span
                    className="mr-1.5 inline-block h-2 w-2 rounded-full"
                    style={{ backgroundColor: transaction.destination_account.color }}
                  />
                  {transaction.destination_account.name}
                </Badge>
              </div>
            )}
          </div>

          {/* Dates */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">Fecha de Transacción</p>
              <p className="privacy-sensitive font-mono text-sm">{transactionDateTime ? formatDateTimeInTZ(transactionDateTime, timezone, { timeFormat }) : "Sin fecha"}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">Mes/Año Registrado</p>
              <p className="privacy-sensitive text-sm">{transaction.month && transaction.year ? `${transaction.month}/${transaction.year}` : "Sin datos"}</p>
            </div>
          </div>

          {/* Amounts */}
          <div className="border-t pt-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wide mb-3">Montos de referencia</p>
            {(transaction.is_account_opening_balance || transaction.investment_transfer_provenance) && (
              <p className="text-xs text-muted-foreground mb-3">Equivalentes informativos; no modifican los movimientos de efectivo registrados.</p>
            )}
            <div className="space-y-2">
              {displayAmounts.ars !== 0 && (
                <div className="flex justify-between items-center">
                  <span className="text-sm">Pesos Argentinos (ARS)</span>
                  <span
                    className={cn(
                      "privacy-sensitive font-mono text-sm font-medium",
                      transaction.transaction_type === "income" && "text-income",
                      transaction.transaction_type === "expense" && "text-expense",
                    )}
                  >
                    {formatCurrency(displayAmounts.ars, "ARS")}
                  </span>
                </div>
              )}
              {displayAmounts.usd_oficial !== 0 && (
                <div className="flex justify-between items-center">
                  <span className="text-sm">USD Oficial</span>
                  <span
                    className={cn(
                      "privacy-sensitive font-mono text-sm font-medium",
                      transaction.transaction_type === "income" && "text-income",
                      transaction.transaction_type === "expense" && "text-expense",
                    )}
                  >
                    {formatCurrency(displayAmounts.usd_oficial, "USD")}
                  </span>
                </div>
              )}
              {displayAmounts.usd_crypto !== 0 && (
                <div className="flex justify-between items-center">
                  <span className="text-sm">USD Crypto</span>
                  <span
                    className={cn(
                      "privacy-sensitive font-mono text-sm font-medium",
                      transaction.transaction_type === "income" && "text-income",
                      transaction.transaction_type === "expense" && "text-expense",
                    )}
                  >
                    {formatCurrency(displayAmounts.usd_crypto, "USD")}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Transfer Details */}
          {transaction.transaction_type === "transfer" && (
            <div className="border-t pt-4">
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-3">Detalles de Transferencia</p>
              <div className="flex flex-wrap gap-2">
                {transaction.is_balance_deducting && (
                  <Badge variant="outline" className="privacy-sensitive text-xs">
                    📊 Impacta balance
                  </Badge>
                )}
                {transaction.transfer_direction && (
                  <Badge variant="outline" className="privacy-sensitive text-xs">
                    {transaction.transfer_direction === "entrada" ? "💰 Entrada" : "📤 Salida"}
                  </Badge>
                )}
                {transaction.category?.is_savings_transfer && (
                  <Badge variant="outline" className="privacy-sensitive text-xs">
                    🏦 Reservas
                  </Badge>
                )}
              </div>
            </div>
          )}

          {/* Detail Badges */}
          {(transaction.is_recurring ||
            transaction.payment_method ||
            transaction.is_tax_deductible ||
            transaction.category?.income_source_type ||
            transaction.debt_name ||
            (transaction.transaction_type === "income" && transaction.is_gross_amount) ||
            Math.abs(transaction.amount_ars) > largeAmountThreshold ||
            isEarlyRegistration) && (
            <div className="border-t pt-4">
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-3">Detalles Transaccionales</p>
              <div className="flex flex-wrap gap-2">
                {transaction.is_recurring && (
                  <Badge variant="outline" className="text-xs">
                    ⏰ Recurrente
                  </Badge>
                )}
                {transaction.payment_method && (
                  <Badge variant="outline" className="text-xs">
                    💳 {transaction.payment_method}
                  </Badge>
                )}
                {transaction.is_tax_deductible && (
                  <Badge variant="outline" className="text-xs">
                    📋 Deducible
                  </Badge>
                )}
                {transaction.category?.income_source_type && (
                  <Badge variant="outline" className="text-xs">
                    📊 {transaction.category.income_source_type}
                  </Badge>
                )}
                {transaction.debt_name && (
                  <Badge variant="outline" className="text-xs">
                    💳 Deuda: {transaction.debt_name}
                  </Badge>
                )}
                {transaction.transaction_type === "income" && transaction.is_gross_amount && (
                  <Badge variant="outline" className="text-xs">
                    📈 Monto Bruto
                  </Badge>
                )}
                {Math.abs(transaction.amount_ars) > largeAmountThreshold && (
                  <Badge variant="outline" className="text-xs">
                    💰 Monto Grande
                  </Badge>
                )}

                {isEarlyRegistration && (
                  <Badge variant="outline" className="text-xs">
                    Registrado anticipadamente
                  </Badge>
                )}
              </div>
            </div>
          )}

          {/* Notes */}
          {transaction.notes && (
            <div className="border-t pt-4">
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">Notas</p>
              <p className="privacy-sensitive text-sm text-muted-foreground break-words">{transaction.notes}</p>
            </div>
          )}

          {/* Metadata */}
          <div className="border-t pt-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wide mb-3">Información del Sistema</p>
            <div className="space-y-2 text-xs text-muted-foreground">
              <div className="flex justify-between items-center">
                <span>Creado:</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">{formatDateTimeInTZ(transaction.created_at, timezone, { timeFormat })}</span>
                  {transaction.creator && (
                    <Badge 
                      variant="outline" 
                      className="privacy-sensitive text-[10px] h-5 font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(transaction.creator.avatar_color) as CSSProperties}
                    >
                      {transaction.creator.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex justify-between items-center">
                <span>Última modificación:</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">{formatDateTimeInTZ(transaction.updated_at, timezone, { timeFormat })}</span>
                  {transaction.updater && (
                    <Badge 
                      variant="outline" 
                      className="privacy-sensitive text-[10px] h-5 font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(transaction.updater.avatar_color) as CSSProperties}
                    >
                      {transaction.updater.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              {transaction.id && (
                <div className="privacy-sensitive flex justify-between font-mono text-[10px] break-all">
                  <span className="mr-2">ID:</span>
                  <span>{transaction.id}</span>
                </div>
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
