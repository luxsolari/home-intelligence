"use client"

import { Suspense, lazy, useState, useTransition } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { ChevronLeft, ChevronRight, Plus, Trash2, CheckCircle } from "lucide-react"
import { Badge } from "@/components/ui/display"
import { Button } from "@/components/ui/form-basics"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/dialog"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/collections"
import {
  createProjectedTransaction,
  deleteProjectedTransaction,
  confirmProjectedTransaction,
} from "@/features/projections/actions"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { toast } from "@/lib/toast"
import type { Transaction, Category, Account, ExchangeRate } from "@/lib/types"
import { cn, getTransactionTypeBadgeStyle } from "@/lib/utils"

const loadTransactionForm = () =>
  import("@/features/transactions/ui/transaction-form").then((mod) => ({ default: mod.TransactionForm }))
const TransactionForm = lazy(loadTransactionForm)

// Month selection and creation
const MONTH_NAMES = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
]

interface ProjectedMonthSelectorProps {
  month: number
  year: number
  unconfirmedCount: number
}

export function ProjectedMonthSelector({ month, year, unconfirmedCount }: ProjectedMonthSelectorProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [isPending, startTransition] = useTransition()

  function navigate(newMonth: number, newYear: number) {
    const params = new URLSearchParams(searchParams.toString())
    params.set("month", String(newMonth))
    params.set("year", String(newYear))
    params.delete("page")
    startTransition(() => router.push(`/proyecciones?${params.toString()}`))
  }

  function handlePrev() {
    if (month === 1) navigate(12, year - 1)
    else navigate(month - 1, year)
  }

  function handleNext() {
    if (month === 12) navigate(1, year + 1)
    else navigate(month + 1, year)
  }

  return (
    <div className="flex items-center gap-3">
      <Button variant="outline" size="icon" onClick={handlePrev} pending={isPending} aria-label="Mes anterior">
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <span className="min-w-[140px] text-center text-sm font-semibold">
        {MONTH_NAMES[month - 1]} {year}
      </span>
      <Button variant="outline" size="icon" onClick={handleNext} pending={isPending} aria-label="Mes siguiente">
        <ChevronRight className="h-4 w-4" />
      </Button>
      {unconfirmedCount > 0 && (
        <span className="bg-muted px-2 py-0.5 font-mono text-xs text-muted-foreground">
          {unconfirmedCount} sin confirmar
        </span>
      )}
    </div>
  )
}

interface ProjectedTransactionFormButtonProps {
  categories: Category[]
  accounts?: Account[]
  exchangeRates?: ExchangeRate[]
}

export function ProjectedTransactionFormButton({
  categories,
  accounts = [],
  exchangeRates,
}: ProjectedTransactionFormButtonProps) {
  const [open, setOpen] = useState(false)

  async function handleCreate(_id: string | null, formData: FormData) {
    const result = await createProjectedTransaction(formData)
    if (result.success) {
      toast({ title: "Proyección creada" })
      setOpen(false)
    } else {
      toast({ title: "Error al crear", description: result.error, variant: "destructive" })
    }
    return result
  }

  return (
    <>
      <Button
        onClick={() => { void loadTransactionForm(); setOpen(true) }}
        onPointerEnter={() => void loadTransactionForm()}
        onFocus={() => void loadTransactionForm()}
      >
        <Plus className="mr-1.5 h-4 w-4" />
        Nueva proyección
      </Button>

      {open && (
        <Suspense fallback={null}>
          <TransactionForm
            open
            onOpenChange={setOpen}
            categories={categories}
            accounts={accounts}
            exchangeRates={exchangeRates}
            customAction={handleCreate}
          />
        </Suspense>
      )}
    </>
  )
}

// Projected transaction rows and confirmation
type ProjectedTransactionWithRelations = Transaction & {
  category: { id: string; name: string; type: string; color: string; icon: string } | null
  creator: { full_name: string; avatar_color: string } | null
  updater: { full_name: string; avatar_color: string } | null
}

interface ProjectedTransactionsTableProps {
  transactions: ProjectedTransactionWithRelations[]
  categories: Category[]
  accounts?: Account[]
  exchangeRates?: ExchangeRate[]
}

const TIPO_LABEL: Record<string, string> = {
  income: "Ingreso",
  expense: "Gasto",
  transfer: "Transferencia",
}

function formatAmount(amount: number): string {
  return new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)
}

export function ProjectedTransactionsTable({ transactions, categories, accounts = [], exchangeRates }: ProjectedTransactionsTableProps) {
  const [deletingTransaction, setDeletingTransaction] = useState<ProjectedTransactionWithRelations | null>(null)
  const [confirmingTransaction, setConfirmingTransaction] = useState<ProjectedTransactionWithRelations | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)

  async function handleConfirm(_id: string | null, formData: FormData) {
    if (!confirmingTransaction) return { success: false, error: "ID de proyección inválido" }
    const result = await confirmProjectedTransaction(confirmingTransaction.id, formData)
    if (result.success) {
      toast({ title: "Transacción confirmada", description: "La proyección se convirtió en una transacción real." })
      setConfirmingTransaction(null)
    } else {
      toast({ title: "Error al confirmar", description: result.error, variant: "destructive" })
    }
    return result
  }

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
      <div className="flex items-center justify-center border border-dashed border-border py-16 text-center">
        <p className="text-sm text-muted-foreground">No hay proyecciones para este mes.</p>
      </div>
    )
  }

  return (
    <>
      <div className="overflow-x-auto border border-border">
        <Table className="[&_th]:px-2 [&_th]:py-2 [&_td]:px-2 [&_td]:py-1.5">
          <TableHeader>
            <TableRow className="bg-muted/40">
              <TableHead className="w-[72px] whitespace-nowrap">Fecha</TableHead>
              <TableHead>Descripción</TableHead>
              <TableHead className="w-[150px]">Categoría</TableHead>
              <TableHead className="w-[60px]">Tipo</TableHead>
              <TableHead className="hidden lg:table-cell w-[130px]">Cuenta</TableHead>
              <TableHead className="w-[90px] text-right">ARS</TableHead>
              <TableHead className="hidden xl:table-cell w-[80px] text-right whitespace-nowrap">USD Of.</TableHead>
              <TableHead className="hidden xl:table-cell w-[80px] text-right whitespace-nowrap">USD Cr.</TableHead>
              <TableHead className="w-[100px] text-right">Acciones</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transactions.map((transaction) => {
              const isIncome = transaction.transaction_type === "income"
              const isExpense = transaction.transaction_type === "expense"
              const amountColor = isIncome
                ? "text-income"
                : isExpense
                  ? "text-expense"
                  : "text-foreground"

              return (
                <TableRow key={transaction.id} className="group">
                  {/* Fecha */}
                  <TableCell className="whitespace-nowrap font-mono text-xs tabular-nums text-muted-foreground">
                    {formatDateOnlyCompactAR(transaction.transaction_date, { includeYear: false })}
                  </TableCell>

                  {/* Description */}
                  <TableCell className="max-w-[180px] truncate text-sm">
                    {transaction.description ?? <span className="text-muted-foreground/60 italic">Sin descripción</span>}
                  </TableCell>

                  {/* Category */}
                  <TableCell>
                    {transaction.category ? (
                      <Badge variant="outline" className="text-xs border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border">
                        {transaction.category.name}
                      </Badge>
                    ) : (
                      <span className="text-xs text-muted-foreground/60 italic">—</span>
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

                  <TableCell className="hidden lg:table-cell max-w-[130px] truncate text-xs">
                    {transaction.account?.name ?? "Sin cuenta"}
                    {transaction.destination_account ? ` → ${transaction.destination_account.name}` : ""}
                  </TableCell>

                  {/* ARS */}
                  <TableCell className={cn("text-right font-mono tabular-nums text-xs privacy-sensitive", amountColor)}>
                    $ {formatAmount(transaction.amount_ars)}
                  </TableCell>

                  {/* USD Oficial */}
                  <TableCell className={cn("hidden xl:table-cell text-right font-mono tabular-nums text-xs privacy-sensitive", amountColor)}>
                    U$D {formatAmount(transaction.amount_usd_oficial)}
                  </TableCell>

                  {/* USD Cripto */}
                  <TableCell className={cn("hidden xl:table-cell text-right font-mono tabular-nums text-xs privacy-sensitive", amountColor)}>
                    U$D {formatAmount(transaction.amount_usd_crypto)}
                  </TableCell>

                  {/* Acciones */}
                  <TableCell className="text-right">
                    <div className="flex items-center justify-end gap-1">
                      {/* Confirmar */}
                      <Button
                        size="sm"
                        variant="outline"
                        className="border-foreground/40 bg-muted text-foreground hover:bg-muted/80"
                        onPointerEnter={() => void loadTransactionForm()}
                        onFocus={() => void loadTransactionForm()}
                        onClick={() => { void loadTransactionForm(); setConfirmingTransaction(transaction) }}
                      >
                        <CheckCircle className="mr-1.5 h-3.5 w-3.5" />
                        Confirmar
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

      {/* Deletion confirmation dialog */}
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

      {confirmingTransaction && (
        <Suspense fallback={null}>
          <TransactionForm
            key={confirmingTransaction.id}
            open
            onOpenChange={(open) => { if (!open) setConfirmingTransaction(null) }}
            categories={categories}
            accounts={accounts}
            exchangeRates={exchangeRates}
            transaction={confirmingTransaction}
            customAction={handleConfirm}
            mode="confirm-projection"
          />
        </Suspense>
      )}
    </>
  )
}
