"use client"

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { cn, formatDateCompactAR } from "@/lib/utils"
import type { Transaction, Category } from "@/lib/types"

type TransactionWithCategory = Transaction & {
  category: { id: string; name: string; type: string; color: string; icon: string } | null
  creator: { full_name: string; avatar_color: string } | null
  updater: { full_name: string; avatar_color: string } | null
}

interface TransactionDetailsModalProps {
  transaction: TransactionWithCategory | null
  open: boolean
  onOpenChange: (open: boolean) => void
  largeAmountThreshold?: number
  monthlyBudget?: number | null
  currentMonthSpending?: number
}

const DEFAULT_LARGE_AMOUNT_THRESHOLD = 100000

export function TransactionDetailsModal({ transaction, open, onOpenChange, largeAmountThreshold = DEFAULT_LARGE_AMOUNT_THRESHOLD, monthlyBudget, currentMonthSpending }: TransactionDetailsModalProps) {
  if (!transaction) return null

  const formatCurrency = (value: number, currency: "ARS" | "USD" = "ARS") => {
    if (!value || value === 0) return "-"
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  const getTypeStyles = (type: string) => {
    switch (type) {
      case "income":
        return "bg-income/10 text-income border-income/20"
      case "expense":
        return "bg-expense/10 text-expense border-expense/20"
      case "transfer":
        return "bg-transfer/10 text-transfer border-transfer/20"
      default:
        return ""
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
        return type
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-lg">{transaction.description}</DialogTitle>
        </DialogHeader>

        <div className="space-y-6">
          {/* Type and Category */}
          <div className="flex gap-4">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Tipo</p>
              <Badge variant="outline" className={cn("text-sm", getTypeStyles(transaction.transaction_type))}>
                {getTypeLabel(transaction.transaction_type)}
              </Badge>
            </div>
            {transaction.category && (
              <div>
                <p className="text-xs text-muted-foreground uppercase tracking-wide mb-1">Categoría</p>
                <Badge variant="outline" className="text-sm">
                  {transaction.category.name}
                </Badge>
              </div>
            )}
          </div>

          {/* Dates */}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">Fecha de Transacción</p>
              <p className="font-mono text-sm">{formatDateCompactAR(transaction.transaction_date, { includeTime: true })}</p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">Mes/Año Registrado</p>
              <p className="text-sm">{transaction.month}/{transaction.year}</p>
            </div>
          </div>

          {/* Amounts */}
          <div className="border-t pt-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wide mb-3">Montos</p>
            <div className="space-y-2">
              {transaction.amount_ars !== 0 && (
                <div className="flex justify-between items-center">
                  <span className="text-sm">Pesos Argentinos (ARS)</span>
                  <span className={cn("font-mono text-sm font-medium", transaction.transaction_type === "income" && "text-income", transaction.transaction_type === "expense" && "text-expense")}>
                    {formatCurrency(transaction.amount_ars, "ARS")}
                  </span>
                </div>
              )}
              {transaction.amount_usd_oficial !== 0 && (
                <div className="flex justify-between items-center">
                  <span className="text-sm">USD Oficial</span>
                  <span className={cn("font-mono text-sm font-medium", transaction.transaction_type === "income" && "text-income", transaction.transaction_type === "expense" && "text-expense")}>
                    {formatCurrency(transaction.amount_usd_oficial, "USD")}
                  </span>
                </div>
              )}
              {transaction.amount_usd_crypto !== 0 && (
                <div className="flex justify-between items-center">
                  <span className="text-sm">USD Crypto</span>
                  <span className={cn("font-mono text-sm font-medium", transaction.transaction_type === "income" && "text-income", transaction.transaction_type === "expense" && "text-expense")}>
                    {formatCurrency(transaction.amount_usd_crypto, "USD")}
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
                  <Badge variant="outline" className="text-xs">
                    📊 Impacta balance
                  </Badge>
                )}
                {transaction.transfer_direction && (
                  <Badge variant="outline" className="text-xs">
                    {transaction.transfer_direction === "entrada" ? "💰 Entrada" : "📤 Salida"}
                  </Badge>
                )}
                {transaction.category?.is_savings_transfer && (
                  <Badge variant="outline" className="text-xs">
                    🏦 Ahorros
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
            (monthlyBudget && currentMonthSpending && currentMonthSpending > monthlyBudget) ||
            (new Date(transaction.created_at).getTime() < new Date(transaction.transaction_date).getTime() - 24 * 60 * 60 * 1000)) && (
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
                {monthlyBudget && currentMonthSpending && currentMonthSpending > monthlyBudget && (
                  <Badge variant="outline" className="text-xs bg-yellow-50 text-yellow-700 border-yellow-200">
                    ⚠️ Supera presupuesto
                  </Badge>
                )}
                {new Date(transaction.created_at).getTime() < new Date(transaction.transaction_date).getTime() - 24 * 60 * 60 * 1000 && (
                  <Badge variant="outline" className="text-xs bg-blue-50 text-blue-700 border-blue-200">
                    📅 Registrado anticipadamente
                  </Badge>
                )}
              </div>
            </div>
          )}

          {/* Notes */}
          {transaction.notes && (
            <div className="border-t pt-4">
              <p className="text-xs text-muted-foreground uppercase tracking-wide mb-2">Notas</p>
              <p className="text-sm text-muted-foreground">{transaction.notes}</p>
            </div>
          )}

          {/* Metadata */}
          <div className="border-t pt-4">
            <p className="text-xs text-muted-foreground uppercase tracking-wide mb-3">Información del Sistema</p>
            <div className="space-y-2 text-xs text-muted-foreground">
              <div className="flex justify-between items-center">
                <span>Creado:</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono">{formatDateCompactAR(transaction.created_at, { includeTime: true })}</span>
                  {transaction.creator && (
                    <Badge 
                      variant="outline" 
                      className="text-[10px] h-5 font-medium"
                      style={{ 
                        backgroundColor: `${transaction.creator.avatar_color}26`,
                        borderColor: transaction.creator.avatar_color,
                        color: transaction.creator.avatar_color 
                      }}
                    >
                      {transaction.creator.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex justify-between items-center">
                <span>Última modificación:</span>
                <div className="flex items-center gap-2">
                  <span className="font-mono">{formatDateCompactAR(transaction.updated_at, { includeTime: true })}</span>
                  {transaction.updater && (
                    <Badge 
                      variant="outline" 
                      className="text-[10px] h-5 font-medium"
                      style={{ 
                        backgroundColor: `${transaction.updater.avatar_color}26`,
                        borderColor: transaction.updater.avatar_color,
                        color: transaction.updater.avatar_color 
                      }}
                    >
                      {transaction.updater.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              {transaction.id && (
                <div className="flex justify-between font-mono text-[10px] break-all">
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
