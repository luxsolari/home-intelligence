"use client"

import { useState } from "react"
import type { CSSProperties } from "react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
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
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react"
import { cn, getTransactionTypeBadgeStyle, getUserBadgeStyle } from "@/lib/utils"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { useTimeFormat } from "@/components/providers/time-format-context"
import { deleteTransaction, deleteMultipleTransactions } from "@/lib/actions/transactions"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import type { Transaction, Category } from "@/lib/types"
import { TransactionForm } from "./transaction-form"
import { TransactionDetailsModal } from "./transaction-details-modal"

type TransactionWithCategory = Transaction & {
  category: { id: string; name: string; type: string; color: string; icon: string } | null
  creator: { full_name: string; avatar_color: string } | null
  updater: { full_name: string; avatar_color: string } | null
}

interface TransactionsTableProps {
  transactions: TransactionWithCategory[]
  categories: Category[]
  largeAmountThreshold?: number
}

export function TransactionsTable({ transactions, categories, largeAmountThreshold = 100000 }: TransactionsTableProps) {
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
    if (selectedIds.size === transactions.length && transactions.length > 0) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(transactions.map(t => t.id)))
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
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[36px] px-2 text-center">
                <Checkbox 
                  checked={transactions.length > 0 && selectedIds.size === transactions.length} 
                  onCheckedChange={toggleAll}
                  aria-label="Seleccionar todas"
                />
              </TableHead>
              <TableHead className="w-[140px]">Fecha</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead>Categoría</TableHead>
              <TableHead className="w-[65px]">Tipo</TableHead>
              <TableHead className="w-[96px] text-right">ARS</TableHead>
              <TableHead className="w-[88px] text-right">USD Ofic.</TableHead>
              <TableHead className="w-[88px] text-right">USD Crip.</TableHead>
              <TableHead className="w-[80px]">Creador</TableHead>
              <TableHead className="w-[44px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transactions.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="h-24 text-center text-muted-foreground">
                  No hay transacciones registradas
                </TableCell>
              </TableRow>
            ) : (
              transactions.map((transaction) => (
                <TableRow
                  key={transaction.id}
                  className={cn("cursor-pointer hover:bg-muted/50", transaction.is_projected && "opacity-60")}
                  style={transaction.is_projected ? { borderLeft: "3px solid #8b5cf6" } : undefined}
                  onClick={() => setSelectedTransaction(transaction)}
                >
                  <TableCell className="px-2 text-center" onClick={(e) => e.stopPropagation()}>
                    <Checkbox 
                      checked={selectedIds.has(transaction.id)} 
                      onCheckedChange={() => toggleOne(transaction.id)}
                      aria-label="Seleccionar transacción"
                    />
                  </TableCell>
                  <TableCell className="font-mono text-sm">{formatDateTimeInTZ(transaction.transaction_occurred_at || transaction.transaction_date, timezone, { timeFormat })}</TableCell>
                  <TableCell className="privacy-sensitive font-medium">
                    {transaction.description}
                    {transaction.is_projected && (
                      <span className="ml-1.5 inline-flex items-center gap-1 rounded-full border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[0.6rem] font-bold text-violet-500">
                        ● Proyectado
                      </span>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {transaction.category ? (
                        <Badge variant="outline" className="font-normal">
                          {transaction.category.name}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">-</span>
                      )}
                      {transaction.transaction_type === "transfer" && transaction.category?.is_savings_transfer && (
                        <Badge variant="outline" className="text-xs">
                          🏦 Ahorros
                        </Badge>
                      )}
                      {transaction.transaction_type === "transfer" && transaction.is_balance_deducting && !transaction.category?.is_savings_transfer && (
                        <Badge variant="outline" className="text-xs">
                          📊 Impacta balance
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline" className={cn("text-xs", getTransactionTypeBadgeStyle(transaction.transaction_type))}>
                      {getTypeLabel(transaction.transaction_type)}
                    </Badge>
                  </TableCell>
                  <TableCell
                    className={cn(
                      "privacy-sensitive text-right font-mono",
                      transaction.transaction_type === "income" && "text-income",
                      transaction.transaction_type === "expense" && "text-expense",
                      transaction.transaction_type === "transfer" && "text-transfer",
                    )}
                  >
                    {formatCurrency(transaction.amount_ars)}
                  </TableCell>
                  <TableCell className="privacy-sensitive text-right font-mono text-muted-foreground">
                    {formatCurrency(transaction.amount_usd_oficial, "USD")}
                  </TableCell>
                  <TableCell className="privacy-sensitive text-right font-mono text-muted-foreground">
                    {formatCurrency(transaction.amount_usd_crypto, "USD")}
                  </TableCell>
                  <TableCell>
                    {transaction.creator ? (
                      <Badge 
                        variant="outline" 
                        className="text-[10px] h-5 font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                        style={getUserBadgeStyle(transaction.creator.avatar_color) as CSSProperties}
                      >
                        {transaction.creator.full_name}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground">-</span>
                    )}
                  </TableCell>

                  <TableCell>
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
          transaction={editingTransaction}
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
