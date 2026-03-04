"use client"

import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { cn, formatDateCompactAR } from "@/lib/utils"
import type { Transaction, Category } from "@/lib/types"

type TransactionWithCategory = Transaction & {
  category: { id: string; name: string; type: string; color: string; icon: string } | null
}

interface TransactionDetailsModalProps {
  transaction: TransactionWithCategory | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function TransactionDetailsModal({ transaction, open, onOpenChange }: TransactionDetailsModalProps) {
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
              <div className="space-y-2">
                <div className="flex gap-4">
                  {transaction.is_balance_deducting && (
                    <>
                      <Badge variant="secondary" className="text-xs">
                        Impacta balance
                      </Badge>
                      {transaction.transfer_direction && (
                        <Badge variant="outline" className="text-xs">
                          {transaction.transfer_direction === "entrada" ? "💰 Entrada (dinero entrante)" : "📤 Salida (dinero saliente)"}
                        </Badge>
                      )}
                    </>
                  )}
                  {transaction.category?.is_savings_transfer && (
                    <Badge variant="secondary" className="text-xs">
                      Transferencia de ahorros
                    </Badge>
                  )}
                </div>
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
              <div className="flex justify-between">
                <span>Creado:</span>
                <span className="font-mono">{formatDateCompactAR(transaction.created_at, { includeTime: true })}</span>
              </div>
              <div className="flex justify-between">
                <span>Última modificación:</span>
                <span className="font-mono">{formatDateCompactAR(transaction.updated_at, { includeTime: true })}</span>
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
