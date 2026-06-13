"use client"

import { useState } from "react"
import { Pencil, Trash2 } from "lucide-react"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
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
import { cn, getTransactionTypeBadgeStyle } from "@/lib/utils"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { deleteProjectedTransaction, updateProjectedTransaction } from "@/lib/actions/projected-transactions"
import { useToast } from "@/hooks/use-toast"
import type { Transaction, Category } from "@/lib/types"
import { TransactionForm } from "@/components/transactions/transaction-form"
import { ConfirmTransactionModal } from "@/components/proyecciones/confirm-transaction-modal"

type ProjectedTransactionWithRelations = Transaction & {
  category: { id: string; name: string; type: string; color: string; icon: string } | null
  creator: { full_name: string; avatar_color: string } | null
  updater: { full_name: string; avatar_color: string } | null
}

interface ProjectedTransactionsTableProps {
  transactions: ProjectedTransactionWithRelations[]
  categories: Category[]
}

const TIPO_LABEL: Record<string, string> = {
  income: "Ingreso",
  expense: "Gasto",
  transfer: "Transferencia",
}

function formatAmount(amount: number): string {
  return new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
}

export function ProjectedTransactionsTable({ transactions, categories }: ProjectedTransactionsTableProps) {
  const { toast } = useToast()
  const [editingTransaction, setEditingTransaction] = useState<ProjectedTransactionWithRelations | null>(null)
  const [deletingTransaction, setDeletingTransaction] = useState<ProjectedTransactionWithRelations | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  async function handleDelete() {
    if (!deletingTransaction) return
    setDeleteLoading(true)
    const result = await deleteProjectedTransaction(deletingTransaction.id)
    setDeleteLoading(false)
    setDeletingTransaction(null)
    if (result.success) {
      toast({ title: "Proyección eliminada", description: "La proyección fue eliminada correctamente." })
    } else {
      toast({ title: "Error al eliminar", description: result.error, variant: "destructive" })
    }
  }

  if (transactions.length === 0) {
    return (
      <div className="flex items-center justify-center rounded-lg border border-dashed border-border py-16 text-center">
        <p className="text-sm text-muted-foreground">No hay proyecciones para este mes.</p>
      </div>
    )
  }

  return (
    <>
      <div className="overflow-x-auto rounded-lg border border-border">
        <Table>
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="whitespace-nowrap">Fecha proy.</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead>Categoría</TableHead>
              <TableHead>Tipo</TableHead>
              <TableHead className="text-right whitespace-nowrap">ARS</TableHead>
              <TableHead className="text-right whitespace-nowrap">USD Oficial</TableHead>
              <TableHead className="text-right whitespace-nowrap">USD Cripto</TableHead>
              <TableHead className="text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transactions.map((transaction) => {
              const isIncome = transaction.transaction_type === "income"
              const isExpense = transaction.transaction_type === "expense"
              const amountColor = isIncome
                ? "text-green-600 dark:text-green-400"
                : isExpense
                  ? "text-red-500 dark:text-red-400"
                  : "text-foreground"

              return (
                <TableRow key={transaction.id} className="group">
                  {/* Fecha */}
                  <TableCell className="whitespace-nowrap font-mono text-xs text-muted-foreground">
                    {formatDateOnlyCompactAR(transaction.transaction_date)}
                  </TableCell>

                  {/* Descripción */}
                  <TableCell className="max-w-[200px] truncate text-sm">
                    {transaction.description ?? <span className="text-muted-foreground/60 italic">Sin descripción</span>}
                  </TableCell>

                  {/* Categoría */}
                  <TableCell>
                    {transaction.category ? (
                      <Badge variant="outline" className="text-xs border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border">
                        {transaction.category.name}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground/60 italic">Sin categoría</span>
                    )}
                  </TableCell>

                  {/* Tipo */}
                  <TableCell>
                    <Badge
                      variant="outline"
                      className={cn("text-xs", getTransactionTypeBadgeStyle(transaction.transaction_type))}
                    >
                      {TIPO_LABEL[transaction.transaction_type] ?? transaction.transaction_type}
                    </Badge>
                  </TableCell>

                  {/* ARS */}
                  <TableCell className={cn("text-right font-mono text-sm privacy-sensitive", amountColor)}>
                    $ {formatAmount(transaction.amount_ars)}
                  </TableCell>

                  {/* USD Oficial */}
                  <TableCell className={cn("text-right font-mono text-sm privacy-sensitive", amountColor)}>
                    U$D {formatAmount(transaction.amount_usd_oficial)}
                  </TableCell>

                  {/* USD Cripto */}
                  <TableCell className={cn("text-right font-mono text-sm privacy-sensitive", amountColor)}>
                    U$D {formatAmount(transaction.amount_usd_crypto)}
                  </TableCell>

                  {/* Acciones */}
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {/* Confirmar */}
                      <ConfirmTransactionModal transaction={transaction} categories={categories} />

                      {/* Editar */}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 opacity-60 hover:opacity-100"
                        title="Editar proyección"
                        onClick={() => setEditingTransaction(transaction)}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        <span className="sr-only">Editar</span>
                      </Button>

                      {/* Eliminar */}
                      <Button
                        size="sm"
                        variant="ghost"
                        className="h-7 w-7 p-0 text-destructive opacity-60 hover:opacity-100 hover:text-destructive"
                        title="Eliminar proyección"
                        onClick={() => setDeletingTransaction(transaction)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span className="sr-only">Eliminar</span>
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              )
            })}
          </TableBody>
        </Table>
      </div>

      {/* Modal de edición */}
      {editingTransaction && (
        <TransactionForm
          open={true}
          onOpenChange={(open) => { if (!open) setEditingTransaction(null) }}
          categories={categories}
          transaction={editingTransaction}
          customAction={async (id, formData) => {
            if (!id) return { success: false, error: "ID inválido" }
            const result = await updateProjectedTransaction(id, formData)
            if (result.success) setEditingTransaction(null)
            return result
          }}
        />
      )}

      {/* Diálogo de confirmación de eliminación */}
      <AlertDialog open={!!deletingTransaction} onOpenChange={(open) => { if (!open) setDeletingTransaction(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar proyección?</AlertDialogTitle>
            <AlertDialogDescription>
              Esta acción eliminará la proyección
              {deletingTransaction?.description ? ` "${deletingTransaction.description}"` : ""} de forma permanente.
              Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteLoading}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={deleteLoading}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleteLoading ? "Eliminando..." : "Eliminar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}
