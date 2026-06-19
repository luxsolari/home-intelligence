"use client"

import { useState } from "react"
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
import { formatDateTimeInTZ } from "@/lib/date-utils"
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
}

export function TransactionsTable({ transactions, categories, accounts = [], largeAmountThreshold = 100000, exchangeRates }: TransactionsTableProps) {
  const router = useRouter()
  const { toast } = useToast()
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

  // Helper function to calculate category spending for current month
  const getCategoryMonthSpending = (categoryId: string | null) => {
    if (!categoryId) return 0
    const currentDate = new Date()
    const currentYear = currentDate.getFullYear()
    const currentMonth = currentDate.getMonth() + 1
    
    return transactions
      .filter(t => t.category_id === categoryId && t.year === currentYear && t.month === currentMonth && t.transaction_type === "expense")
      .reduce((sum, t) => sum + Math.abs(t.amount_ars), 0)
  }

  // Get monthly budget for selected transaction's category
  const getMonthlyBudget = (categoryId: string | null) => {
    if (!categoryId) return null
    const category = categories.find(c => c.id === categoryId)
    return category?.monthly_budget || null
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
        <div className="bg-muted p-3 mb-4 rounded-md flex items-center justify-between border animate-in slide-in-from-top-2">
          <span className="text-sm font-medium">{selectedIds.size} transacciones seleccionadas</span>
          <Button variant="destructive" size="sm" onClick={() => setShowBulkDeleteDialog(true)}>
            <Trash2 className="mr-2 h-4 w-4" /> Eliminar selección
          </Button>
        </div>
      )}
      <div className="rounded-md border">
        <Table className="[&_th]:px-2 [&_th]:py-2 [&_td]:px-2 [&_td]:py-1.5">
          <TableHeader>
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
              <TableHead className="w-[150px]">Categoría</TableHead>
              <TableHead className="w-[60px]">Tipo</TableHead>
              <TableHead className="w-[90px] text-right">ARS</TableHead>
              <TableHead className="hidden xl:table-cell w-[80px] text-right">USD Of.</TableHead>
              <TableHead className="hidden xl:table-cell w-[80px] text-right">USD Cr.</TableHead>
              <TableHead className="hidden xl:table-cell w-[100px]">Cuenta</TableHead>
              <TableHead className="w-[72px]">Creador</TableHead>
              <TableHead className="w-10"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transactions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={11} className="h-24 text-center text-muted-foreground">
                  No hay transacciones registradas
                </TableCell>
              </TableRow>
            ) : (
              transactions.map((transaction) => (
                <TableRow
                  key={transaction.id}
                  className={cn("cursor-pointer hover:bg-muted/50", transaction.is_projected && "opacity-60 border-l-[3px] border-l-violet-500")}
                  onClick={() => setSelectedTransaction(transaction)}
                >
                  <TableCell className="px-2 text-center" onClick={(e) => e.stopPropagation()}>
                    <Checkbox 
                      checked={selectedIds.has(transaction.id)} 
                      onCheckedChange={() => toggleOne(transaction.id)}
                      disabled={transaction.is_account_opening_balance}
                      aria-label="Seleccionar transacción"
                    />
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums">
                    {formatDateTimeInTZ(transaction.transaction_occurred_at || transaction.transaction_date, timezone, { timeFormat, includeYear: false })}
                  </TableCell>
                  <TableCell className="privacy-sensitive font-medium text-sm max-w-[300px] truncate">
                    {transaction.description}
                    {transaction.is_projected && (
                      <span className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-violet-500/40 bg-violet-500/15 px-1.5 py-0.5 text-[0.6rem] font-bold text-violet-500">
                        ● Proy.
                      </span>
                    )}
                    {transaction.is_account_opening_balance && (
                      <span className="ml-1.5 inline-flex items-center gap-1">
                        <span className="inline-flex items-center rounded-full border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 text-[0.6rem] font-bold text-destructive">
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
                  <TableCell>
                    {transaction.category ? (
                      <Badge variant="outline" className="font-normal text-xs max-w-[220px] justify-start">
                        <span className="truncate">{transaction.category.name}</span>
                      </Badge>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={cn("text-xs max-w-[150px]", getTransactionTypeBadgeStyle(transaction.transaction_type))}>
                      {getTypeLabel(transaction.transaction_type)}
                    </Badge>
                  </TableCell>
                  <TableCell
                    className={cn(
                      "privacy-sensitive text-right font-mono text-xs tabular-nums",
                      transaction.transaction_type === "income" && "text-income",
                      transaction.transaction_type === "expense" && "text-expense",
                      transaction.transaction_type === "transfer" && "text-transfer",
                    )}
                  >
                    {formatCurrency(transaction.amount_ars)}
                  </TableCell>
                  <TableCell className="hidden xl:table-cell privacy-sensitive text-right font-mono text-xs tabular-nums text-muted-foreground">
                    {formatCurrency(transaction.amount_usd_oficial, "USD")}
                  </TableCell>
                  <TableCell className="hidden xl:table-cell privacy-sensitive text-right font-mono text-xs tabular-nums text-muted-foreground">
                    {formatCurrency(transaction.amount_usd_crypto, "USD")}
                  </TableCell>
                  <TableCell className="hidden xl:table-cell">
                    {transaction.account ? (
                      <Badge variant="outline" className={cn("text-[10px] h-5 max-w-[90px] justify-start font-normal", getAccountTypeBadgeStyle(transaction.account.type))}>
                        <span className="truncate">{transaction.account.name}</span>
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell>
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

                  <TableCell>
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
        largeAmountThreshold={largeAmountThreshold}        monthlyBudget={selectedTransaction ? getMonthlyBudget(selectedTransaction.category_id) : undefined}
        currentMonthSpending={selectedTransaction ? getCategoryMonthSpending(selectedTransaction.category_id) : undefined}      />
    </>
  )
}
