"use client"

import { Fragment, useMemo, useState } from "react"
import type { CSSProperties } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Info, MoreHorizontal, Pencil, Trash2 } from "lucide-react"
import { cn, getTransactionTypeBadgeStyle, getUserBadgeStyle } from "@/lib/utils"
import { formatDateOnlyCompactAR, formatDateTimeInTZ } from "@/lib/date-utils"
import type { DayEndBalance } from "@/lib/account-balance-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { useTimeFormat } from "@/components/providers/time-format-context"
import { deleteTransaction, deleteMultipleTransactions } from "@/lib/actions/transactions"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import type { Transaction, Category, Account, ExchangeRate } from "@/lib/types"
import { getAccountTypeBadgeStyle } from "@/lib/utils"
import { TransactionForm } from "./transaction-form"
import { TransactionDetailsModal } from "./transaction-details-modal"

type TransactionWithCategory = Transaction & {
  category: { id: string; name: string; type: string; color: string; icon: string } | null
  account?: { id: string; name: string; type: string; color: string; currency: string } | null
  destination_account?: { id: string; name: string; type: string; color: string; currency: string } | null
  creator: { full_name: string; avatar_color: string } | null
  updater: { full_name: string; avatar_color: string } | null
}

interface TransactionsTableProps {
  transactions: TransactionWithCategory[]
  categories: Category[]
  accounts?: Account[]
  largeAmountThreshold?: number
  exchangeRates?: ExchangeRate[]
  /** Saldo de cierre por fecha para las cuentas en vista. */
  dayBalances?: Record<string, DayEndBalance>
  hasArs?: boolean
  hasUsd?: boolean
}

/** Agrupa la lista, ya ordenada por fecha, en tramos de un día. */
function groupByDay(transactions: TransactionWithCategory[]) {
  const groups: Array<{ date: string; rows: TransactionWithCategory[] }> = []
  for (const transaction of transactions) {
    const date = transaction.transaction_date
    const last = groups[groups.length - 1]
    if (last && last.date === date) last.rows.push(transaction)
    else groups.push({ date, rows: [transaction] })
  }
  return groups
}

export function TransactionsTable({ transactions, categories, accounts = [], largeAmountThreshold = 100000, exchangeRates, dayBalances, hasArs = true, hasUsd = false }: TransactionsTableProps) {
  const router = useRouter()
  const { toast } = useToast()
  const dayGroups = useMemo(() => groupByDay(transactions), [transactions])
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  const [editingTransaction, setEditingTransaction] = useState<TransactionWithCategory | null>(null)
  const [selectedTransaction, setSelectedTransaction] = useState<TransactionWithCategory | null>(null)
  const [deletingTransaction, setDeletingTransaction] = useState<TransactionWithCategory | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  const [showBulkDeleteDialog, setShowBulkDeleteDialog] = useState(false)

  const toggleAll = () => {
    const selectableTransactions = transactions.filter((transaction) => !transaction.is_account_opening_balance)
    if (selectedIds.size === selectableTransactions.length && selectableTransactions.length > 0) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(selectableTransactions.map((transaction) => transaction.id)))
    }
  }

  const toggleOne = (id: string) => {
    const newSet = new Set(selectedIds)
    if (newSet.has(id)) newSet.delete(id)
    else newSet.add(id)
    setSelectedIds(newSet)
  }



  const formatCurrency = (value: number, currency: "ARS" | "USD" = "ARS") => {
    if (!value || value === 0) return "-"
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
        return "Transf."
      default:
        return type
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingTransaction) return
    setDeleteLoading(true)
    const result = await deleteTransaction(deletingTransaction.id)
    setDeleteLoading(false)
    setDeletingTransaction(null)
    if (result.success && !result.pending) {
      router.refresh()
      toast({ title: "Transacción eliminada", description: "La transacción se eliminó correctamente" })
    } else if (result.pending) {
      toast({ title: "Solicitud enviada", description: "Tu pedido de eliminación fue enviado al administrador" })
    } else {
      toast({ title: "Error al eliminar", description: result.error, variant: "destructive" })
    }
  }

  async function handleBulkDeleteConfirm() {
    setDeleteLoading(true)
    const result = await deleteMultipleTransactions(Array.from(selectedIds))
    setDeleteLoading(false)
    setShowBulkDeleteDialog(false)
    
    if (result.successCount > 0 || result.pendingCount > 0) {
      setSelectedIds(new Set())
      const parts = []
      if (result.successCount > 0) parts.push(`${result.successCount} eliminadas directamente`)
      if (result.pendingCount > 0) parts.push(`${result.pendingCount} enviadas a aprobación`)
      
      toast({
        title: "Acción masiva completada",
        description: parts.join(" y ") + ".",
      })
    }
    
    if (result.errorCount > 0) {
      toast({
        title: "Hubo errores",
        description: `Falló la eliminación de ${result.errorCount} transacciones. ${result.errors.join(". ")}`,
        variant: "destructive"
      })
    }
    
    router.refresh()
  }

  return (
    <>
      {selectedIds.size > 0 && (
        <div className="mb-4 flex items-center justify-between border bg-muted p-3 animate-in slide-in-from-top-2">
          <span className="text-sm font-medium">{selectedIds.size} transacciones seleccionadas</span>
          <Button variant="destructive" size="sm" onClick={() => setShowBulkDeleteDialog(true)}>
            <Trash2 className="mr-2 h-4 w-4" /> Eliminar selección
          </Button>
        </div>
      )}
      {/* El ancho útil lo define este contenedor, no la ventana: la barra lateral
          se lleva casi 300px, así que las columnas secundarias deben aparecer
          según el espacio real y no según el viewport. */}
      <div className="@container border dark:border-border/50">
        {/* Abajo de @2xl las filas son fichas en grilla, así que la tabla y su
              cuerpo dejan el modelo de columnas para que cada ficha ocupe el
              ancho real del contenedor. */}
          <Table className="[&_th]:px-2 [&_th]:py-2 [&_td]:px-2 [&_td]:py-1.5 @max-2xl:block">
          <TableHeader className="@max-2xl:hidden">
            <TableRow>
              <TableHead className="w-8 text-center">
                <Checkbox
                  checked={transactions.length > 0 && selectedIds.size === transactions.length}
                  onCheckedChange={toggleAll}
                  aria-label="Seleccionar todas"
                />
              </TableHead>
              <TableHead className="w-[88px]">Fecha</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead className="hidden w-[150px] @2xl:table-cell">Categoría</TableHead>
              <TableHead className="w-[60px]">Tipo</TableHead>
              <TableHead className="w-[90px] text-right">ARS</TableHead>
              <TableHead className="hidden @7xl:table-cell w-[80px] text-right">USD Of.</TableHead>
              <TableHead className="hidden @7xl:table-cell w-[80px] text-right">USD Cr.</TableHead>
              <TableHead className="hidden @7xl:table-cell w-[100px]">Cuenta</TableHead>
              <TableHead className="hidden w-[72px] @2xl:table-cell">Creador</TableHead>
              <TableHead className="w-10"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody className="@max-2xl:block">
            {transactions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={11} className="h-24 text-center text-muted-foreground @max-2xl:block">
                  No hay transacciones registradas
                </TableCell>
              </TableRow>
            ) : (
              dayGroups.map((group) => (
                <Fragment key={group.date}>
                  <TableRow className="hover:bg-transparent @max-2xl:block">
                    <TableCell colSpan={11} className="border-t-2 border-border px-2 pb-1 pt-3 @max-2xl:block">
                      {/* La tabla desplaza en horizontal; el resumen queda fijo
                          a la izquierda para no perderse fuera de la vista. */}
                      <div className="sticky left-2 inline-flex flex-col items-start gap-x-4 gap-y-0.5 sm:flex-row sm:flex-wrap sm:items-baseline">
                        <span className="font-mono text-xs font-bold uppercase tracking-[0.14em]">
                          {formatDateOnlyCompactAR(group.date)}
                        </span>
                        {dayBalances?.[group.date] && (
                          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                              Saldo del día
                            </span>
                            {hasArs && (
                              <span className="privacy-sensitive font-mono text-xs tabular-nums">
                                {formatCurrency(dayBalances[group.date].ars, "ARS")}
                              </span>
                            )}
                            {hasUsd && (
                              <span className="privacy-sensitive font-mono text-xs tabular-nums">
                                {formatCurrency(dayBalances[group.date].usd, "USD")}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                  {group.rows.map((transaction) => (
                <TableRow
                  key={transaction.id}
                  className={cn(
                    "cursor-pointer hover:bg-muted/50",
                    // Seis columnas no entran en un teléfono y el importe queda
                    // fuera de pantalla, así que abajo de @2xl la fila se
                    // reordena como ficha: hora y descripción arriba con el
                    // importe a la derecha, tipo y categoría debajo.
                    "@max-2xl:grid @max-2xl:grid-cols-[auto_minmax(0,1fr)_auto] @max-2xl:items-center @max-2xl:gap-x-3 @max-2xl:gap-y-1 @max-2xl:px-2 @max-2xl:py-2.5",
                    transaction.is_projected && "border-l-[3px] border-l-foreground/50 opacity-60",
                  )}
                  onClick={() => setSelectedTransaction(transaction)}
                >
                  <TableCell className="px-2 text-center @max-2xl:hidden" onClick={(e) => e.stopPropagation()}>
                    <Checkbox 
                      checked={selectedIds.has(transaction.id)} 
                      onCheckedChange={() => toggleOne(transaction.id)}
                      disabled={transaction.is_account_opening_balance}
                      aria-label="Seleccionar transacción"
                    />
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums @max-2xl:col-start-1 @max-2xl:row-start-1">
                    {formatDateTimeInTZ(transaction.transaction_occurred_at || transaction.transaction_date, timezone, { timeFormat, includeYear: false })}
                  </TableCell>
                  <TableCell className="privacy-sensitive truncate text-sm font-medium max-w-[300px] @max-2xl:col-start-2 @max-2xl:col-span-2 @max-2xl:row-start-1 @max-2xl:min-w-0 @max-2xl:max-w-none">
                    {transaction.description}
                    {transaction.is_projected && (
                      <span className="ml-1.5 inline-flex items-center gap-1 border border-foreground/40 bg-muted px-1.5 py-0.5 font-mono text-[0.6rem] font-bold text-foreground">
                        ● Proy.
                      </span>
                    )}
                    {transaction.is_account_opening_balance && (
                      <span className="ml-1.5 inline-flex items-center gap-1">
                        <span className="inline-flex items-center border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 font-mono text-[0.6rem] font-bold text-destructive">
                          Auto-generada
                        </span>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <button
                              type="button"
                              className="inline-flex h-4 w-4 items-center justify-center rounded-full text-destructive/80 hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                              aria-label="Información sobre la transacción auto-generada"
                              onClick={(event) => event.stopPropagation()}
                            >
                              <Info className="h-3.5 w-3.5" />
                            </button>
                          </TooltipTrigger>
                          <TooltipContent side="top" sideOffset={6} className="max-w-72 text-[11px] leading-relaxed">
                            Esta transacción se sincroniza automáticamente. Para modificarla, andá a Cuentas, editá la cuenta asociada y cambiá su saldo inicial o la fecha del saldo.
                          </TooltipContent>
                        </Tooltip>
                      </span>
                    )}
                  </TableCell>
                  <TableCell className="@2xl:table-cell @max-2xl:col-start-2 @max-2xl:row-start-2 @max-2xl:block @max-2xl:min-w-0">
                    {transaction.category ? (
                      <Badge variant="outline" className="font-normal text-xs max-w-[220px] @max-2xl:max-w-full justify-start">
                        <span className="truncate">{transaction.category.name}</span>
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell className="@max-2xl:col-start-1 @max-2xl:row-start-2">
                    <Badge variant="outline" className={cn("text-xs max-w-[150px]", getTransactionTypeBadgeStyle(transaction.transaction_type))}>
                      {getTypeLabel(transaction.transaction_type)}
                    </Badge>
                  </TableCell>
                  <TableCell
                    className={cn(
                      "privacy-sensitive text-right font-mono text-xs tabular-nums @2xl:text-sm @2xl:font-semibold",
                      "@max-2xl:col-start-3 @max-2xl:row-start-2 @max-2xl:text-sm @max-2xl:font-bold",
                      transaction.transaction_type === "income" && "text-income",
                      transaction.transaction_type === "expense" && "text-expense",
                      transaction.transaction_type === "transfer" && "text-transfer",
                    )}
                  >
                    {formatCurrency(transaction.amount_ars)}
                  </TableCell>
                  <TableCell className="hidden @7xl:table-cell privacy-sensitive text-right font-mono text-xs tabular-nums text-muted-foreground @7xl:text-[13px]">
                    {formatCurrency(transaction.amount_usd_oficial, "USD")}
                  </TableCell>
                  <TableCell className="hidden @7xl:table-cell privacy-sensitive text-right font-mono text-xs tabular-nums text-muted-foreground @7xl:text-[13px]">
                    {formatCurrency(transaction.amount_usd_crypto, "USD")}
                  </TableCell>
                  <TableCell className="hidden @7xl:table-cell">
                    {transaction.account ? (
                      <Badge variant="outline" className={cn("text-[10px] h-5 max-w-[90px] justify-start font-normal", getAccountTypeBadgeStyle(transaction.account.type))}>
                        <span className="truncate">{transaction.account.name}</span>
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell className="hidden @2xl:table-cell">
                    {transaction.creator ? (
                      <Badge
                        variant="outline"
                        className="max-w-[66px] justify-start text-[10px] h-5 font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                        style={getUserBadgeStyle(transaction.creator.avatar_color) as CSSProperties}
                      >
                        <span className="truncate">{transaction.creator.full_name.split(" ")[0]}</span>
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">-</span>
                    )}
                  </TableCell>

                  <TableCell className="@max-2xl:hidden">
                    {!transaction.is_account_opening_balance && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <MoreHorizontal className="h-4 w-4" />
                            <span className="sr-only">Acciones</span>
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem onClick={(e) => { e.stopPropagation(); setEditingTransaction(transaction) }}>
                            <Pencil className="mr-2 h-4 w-4" />
                            Editar
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            onClick={(e) => { e.stopPropagation(); setDeletingTransaction(transaction) }}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Eliminar
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}
                  </TableCell>
                </TableRow>
                  ))}
                </Fragment>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <AlertDialog open={!!deletingTransaction} onOpenChange={(open) => { if (!open) setDeletingTransaction(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar transacción?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción no se puede deshacer. Se eliminará permanentemente la transacción
              {deletingTransaction?.description && (
                <> &ldquo;<strong>{deletingTransaction.description}</strong>&rdquo;</>
              )}.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteLoading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteConfirm} disabled={deleteLoading}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showBulkDeleteDialog} onOpenChange={setShowBulkDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar {selectedIds.size} transacciones?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción eliminará todas las transacciones seleccionadas. Dependiendo de tus permisos, 
              algunas podrían requerir la aprobación de un administrador.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteLoading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleBulkDeleteConfirm} disabled={deleteLoading}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {editingTransaction && (
        <TransactionForm
          open={!!editingTransaction}
          onOpenChange={(open) => !open && setEditingTransaction(null)}
          categories={categories}
          accounts={accounts}
          transaction={editingTransaction}
          exchangeRates={exchangeRates}
        />
      )}

      <TransactionDetailsModal
        transaction={selectedTransaction}
        open={!!selectedTransaction}
        onOpenChange={(open) => !open && setSelectedTransaction(null)}
        largeAmountThreshold={largeAmountThreshold}
      />
    </>
  )
}
