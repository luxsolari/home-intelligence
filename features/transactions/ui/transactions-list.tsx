"use client"

import { Fragment, Suspense, lazy, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from "react"
import { useRouter, useSearchParams } from "next/navigation"
import { visibleSelection } from "@/features/transactions/selection"
import { isGeneratedInvestmentTransfer } from "@/features/transactions/generated-transfer-provenance"
import { transactionFxDisplay } from "@/features/transactions/transaction-fx-display"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/dialog"
import { Badge } from "@/components/ui/display"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/floating"
import { Button, Input } from "@/components/ui/form-basics"
import {
  Calendar,
  Checkbox,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/selections"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/collections"
import {
  CalendarClock,
  CalendarIcon,
  Info,
  Loader2,
  MoreHorizontal,
  Pencil,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from "lucide-react"
import type { DateRange } from "react-day-picker"
import { useTimeFormat, useTimezone } from "@/components/providers/preferences"
import type { Profile } from "@/features/people/profiles"
import { deleteMultipleTransactions, deleteTransaction } from "@/features/transactions/actions"
import { formatDateOnlyCompactAR, formatDateTimeInTZ } from "@/lib/date-utils"
import type { SnapshotDayEndBalance } from "@/lib/money-utils"

const loadTransactionDetailsModal = () =>
  import("@/features/transactions/ui/transaction-details-modal").then((mod) => ({ default: mod.TransactionDetailsModal }))
const TransactionDetailsModal = lazy(loadTransactionDetailsModal)
const loadTransactionForm = () =>
  import("@/features/transactions/ui/transaction-form").then((mod) => ({ default: mod.TransactionForm }))
const TransactionForm = lazy(loadTransactionForm)
import { toast } from "@/lib/toast"
import type { Account, Category, ExchangeRate, Transaction } from "@/lib/types"
import { ACCOUNT_TYPE_BADGE_CLASS, cn, getTransactionTypeBadgeStyle, getUserBadgeStyle } from "@/lib/utils"

type TransactionWithCategory = Omit<Transaction, "transaction_date"> & {
  transaction_date: string | null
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
  /** Closing balance by date for visible accounts. */
  dayBalances?: Record<string, SnapshotDayEndBalance>
  hasArs?: boolean
  hasUsd?: boolean
  selectionContext?: string
  partialBadges?: Record<string, string[]>
  periodBadges?: Record<string, string[]>
}

const DELETE_QUARANTINE_KEY = "transactions:delete-quarantine:v1"

function readDeleteQuarantine(): Set<string> {
  const raw = sessionStorage.getItem(DELETE_QUARANTINE_KEY)
  if (raw === null) return new Set()
  const ids: unknown = JSON.parse(raw)
  if (!Array.isArray(ids) || !ids.every((id) => typeof id === "string" && id.length > 0)) throw new Error("Invalid quarantine")
  return new Set(ids)
}

function changeDeleteQuarantine(add: string[], remove: string[]): Set<string> {
  const ids = readDeleteQuarantine()
  for (const id of add) ids.add(id)
  for (const id of remove) ids.delete(id)
  sessionStorage.setItem(DELETE_QUARANTINE_KEY, JSON.stringify([...ids]))
  return ids
}

/** Group the date-sorted list into day sections. */
function groupByDay(transactions: TransactionWithCategory[]) {
  const groups: Array<{ date: string | null; rows: TransactionWithCategory[] }> = []
  for (const transaction of transactions) {
    const date = transaction.transaction_date ?? null
    const last = groups[groups.length - 1]
    if (last && last.date === date) last.rows.push(transaction)
    else groups.push({ date, rows: [transaction] })
  }
  return groups
}

export function TransactionsTable({ transactions, categories, accounts = [], largeAmountThreshold = 100000, exchangeRates, dayBalances, hasArs = true, hasUsd = false, selectionContext = "", partialBadges = {}, periodBadges = {} }: TransactionsTableProps) {
  const router = useRouter()
  const dayGroups = useMemo(() => groupByDay(transactions), [transactions])
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  // The DB flag is a snapshot: after household midnight it changes on the next
  // server refresh/navigation, not on a device-clock timer.
  const [editingTransaction, setEditingTransaction] = useState<TransactionWithCategory | null>(null)
  const [selectedTransaction, setSelectedTransaction] = useState<TransactionWithCategory | null>(null)
  const [deletingTransaction, setDeletingTransaction] = useState<TransactionWithCategory | null>(null)
  const [deleteLoading, setDeleteLoading] = useState(false)
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())
  // A lost response can still be processing; changing filters is not reconciliation.
  const [uncertainIds, setUncertainIds] = useState<Set<string>>(new Set())
  const [storageReady, setStorageReady] = useState(false)
  const [storageFailed, setStorageFailed] = useState(false)
  useLayoutEffect(() => {
    // Hydrate browser-only storage before the table can accept destructive actions.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    try { setUncertainIds(readDeleteQuarantine()); setStorageReady(true) }
    catch { setStorageFailed(true) }
  }, [])
  function persistQuarantine(add: string[], remove: string[]) {
    try { return changeDeleteQuarantine(add, remove) }
    catch { setStorageFailed(true); return null }
  }
  const [showBulkDeleteDialog, setShowBulkDeleteDialog] = useState(false)
  const bulkInFlight = useRef(false)
  const singleInFlight = useRef(false)
  const selectionEpoch = useRef(0)
  // Only committed scope changes invalidate in-flight requests; abandoned renders
  // must not mutate the epoch shared with the currently visible tree.
  useLayoutEffect(() => { selectionEpoch.current++ }, [selectionContext])

  const selectableTransactions = useMemo(() => transactions.filter((transaction) => !transaction.is_account_opening_balance && !transaction.operation_id && !uncertainIds.has(transaction.id)), [transactions, uncertainIds])
  const selectableIds = useMemo(() => new Set(selectableTransactions.map((transaction) => transaction.id)), [selectableTransactions])
  const [previousSelectableIds, setPreviousSelectableIds] = useState(selectableIds)
  const [previousSelectionContext, setPreviousSelectionContext] = useState(selectionContext)
  if (previousSelectableIds !== selectableIds || previousSelectionContext !== selectionContext) {
    const scopeChanged = previousSelectionContext !== selectionContext

    setPreviousSelectableIds(selectableIds)
    setPreviousSelectionContext(selectionContext)
    setSelectedIds(scopeChanged ? new Set() : visibleSelection(selectedIds, selectableIds))
    setShowBulkDeleteDialog(false)
  }
  const visibleSelectedIds = useMemo(() => visibleSelection(selectedIds, selectableIds), [selectedIds, selectableIds])

  const toggleAll = () => {
    if (visibleSelectedIds.size === selectableTransactions.length && selectableTransactions.length > 0) {
      setSelectedIds(new Set())
    } else {
      setSelectedIds(new Set(selectableTransactions.map((transaction) => transaction.id)))
    }
  }

  const toggleOne = (id: string) => {
    const newSet = new Set(visibleSelectedIds)
    if (newSet.has(id)) newSet.delete(id)
    else newSet.add(id)
    setSelectedIds(newSet)
  }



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
        return "Transf."
      default:
        return type
    }
  }

  async function handleDeleteConfirm() {
    if (!deletingTransaction || uncertainIds.has(deletingTransaction.id) || singleInFlight.current || bulkInFlight.current) return
    if (!storageReady || storageFailed || !persistQuarantine([deletingTransaction.id], [])) return
    singleInFlight.current = true
    setDeleteLoading(true)
    let result: Awaited<ReturnType<typeof deleteTransaction>>
    try {
      result = await deleteTransaction(deletingTransaction.id)
    } catch {
      result = { success: false, unknown: true }
    }
    singleInFlight.current = false
    setDeleteLoading(false)
    setDeletingTransaction(null)
    if (!result.unknown) {
      const remaining = persistQuarantine([], [deletingTransaction.id])
      if (remaining) setUncertainIds(remaining)
    }
    if (result.unknown) {
      setUncertainIds((current) => new Set([...current, deletingTransaction.id]))
      setSelectedIds((current) => { const next = new Set(current); next.delete(deletingTransaction.id); return next })
      router.refresh()
      toast({ title: "Resultado desconocido", description: "La eliminación o solicitud podría haber ocurrido o seguir procesándose. Comprueba el estado antes de actuar de nuevo.", variant: "destructive" })
    } else if (result.success && !result.pending) {
      router.refresh()
      toast({ title: "Transacción eliminada", description: "La transacción se eliminó correctamente" })
    } else if (result.pending) {
      setSelectedIds((current) => { const next = new Set(current); next.delete(deletingTransaction.id); return next })
      router.refresh()
      toast({ title: "Solicitud enviada", description: "Tu pedido de eliminación fue enviado al administrador" })
    } else {
      toast({ title: "Error al eliminar", description: result.error, variant: "destructive" })
    }
  }

  async function handleBulkDeleteConfirm() {
    const targets = [...visibleSelectedIds]
    if (targets.length === 0) {
      setShowBulkDeleteDialog(false)
      return
    }
    if (bulkInFlight.current || singleInFlight.current) return
    if (!storageReady || storageFailed || !persistQuarantine(targets, [])) return
    bulkInFlight.current = true
    const epoch = selectionEpoch.current
    setDeleteLoading(true)
    let result: Awaited<ReturnType<typeof deleteMultipleTransactions>>
    try {
      result = await deleteMultipleTransactions(targets)
    } catch {
      const affected = new Set(targets)
      setUncertainIds((current) => new Set([...current, ...affected]))
      setSelectedIds((current) => new Set([...current].filter((id) => !affected.has(id))))
      setShowBulkDeleteDialog(false)
      router.refresh()
      toast({ title: "Resultado desconocido", description: "Algunas eliminaciones o solicitudes podrían haber ocurrido o seguir procesándose. Comprueba el estado antes de actuar de nuevo.", variant: "destructive" })
      return
    } finally {
      bulkInFlight.current = false
      setDeleteLoading(false)
    }
    setShowBulkDeleteDialog(false)
    const definite = result.outcomes.filter((outcome) => outcome.status !== "unknown" && outcome.status !== "unattempted").map((outcome) => outcome.id)
    const remaining = persistQuarantine([], definite)
    if (remaining) setUncertainIds(remaining)
    const uncertain = result.outcomes.some((outcome) => outcome.status === "unknown")
    if (uncertain) {
      const affected = new Set(targets)
      setSelectedIds((current) => new Set([...current].filter((id) => !affected.has(id))))
    } else if (selectionEpoch.current === epoch) {
      const completed = new Set(result.outcomes.filter((outcome) => outcome.status !== "error").map((outcome) => outcome.id))
      setSelectedIds((current) => new Set([...current].filter((id) => !completed.has(id))))
    }
    
    if (result.successCount > 0 || result.pendingCount > 0) {
      const parts = []
      if (result.successCount > 0) parts.push(`${result.successCount} eliminadas directamente`)
      if (result.pendingCount > 0) parts.push(`${result.pendingCount} enviadas a aprobación`)
      
      toast({
        title: uncertain ? "Resultados confirmados" : "Acción masiva completada",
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
    
    if (uncertain) {
      const unattempted = result.outcomes.filter((outcome) => outcome.status === "unattempted").length
      toast({ title: "Resultado desconocido", description: `Algunas eliminaciones o solicitudes podrían haber ocurrido o seguir procesándose. ${unattempted} transacciones no se intentaron. Comprueba el estado antes de actuar de nuevo.`, variant: "destructive" })
    }
    router.refresh()
  }

  return (
    <>
      {(storageFailed || !storageReady) && <div role="alert" className="mb-4 border border-destructive p-3 text-sm">No se puede acceder al almacenamiento de esta sesión. Las eliminaciones están bloqueadas para evitar reintentos inseguros.</div>}
      {uncertainIds.size > 0 && (
        <div role="alert" className="mb-4 border border-destructive p-3 text-sm">
          <p>El resultado de una eliminación o solicitud es desconocido y podría seguir procesándose. Las transacciones afectadas están bloqueadas en cualquier filtro. Comprobá su estado y reconciliá el resultado antes de desbloquearlas; actualizar la página no garantiza que el procesamiento haya terminado.</p>
          <Button variant="outline" size="sm" disabled={storageFailed || deleteLoading} onClick={() => { const remaining = persistQuarantine([], [...uncertainIds]); if (remaining) setUncertainIds(remaining) }}>Confirmar revisión</Button>
        </div>
      )}
      {visibleSelectedIds.size > 0 && (
        <div className="mb-4 flex items-center justify-between border bg-muted p-3 animate-in slide-in-from-top-2">
          <span className="text-sm font-medium">{visibleSelectedIds.size} transacciones seleccionadas</span>
          <Button variant="destructive" size="sm" onClick={() => setShowBulkDeleteDialog(true)}>
            <Trash2 className="mr-2 h-4 w-4" /> Eliminar selección
          </Button>
        </div>
      )}
      {/* Use container width for columns; the sidebar consumes almost 300px. */}
      <div className="@container border dark:border-border/50">
        {/* Below @2xl, rows become cards and no longer use table columns. */}
          <Table className="[&_th]:px-2 [&_th]:py-2 [&_td]:px-2 [&_td]:py-1.5 @max-2xl:block">
          <TableHeader className="@max-2xl:hidden">
            <TableRow>
              <TableHead className="w-8 text-center">
                <Checkbox
                  checked={selectableTransactions.length > 0 && visibleSelectedIds.size === selectableTransactions.length}
                  disabled={selectableTransactions.length === 0}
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
                <Fragment key={group.date ?? "undated"}>
                  <TableRow className="hover:bg-transparent @max-2xl:block">
                    <TableCell colSpan={11} className="border-t-2 border-border px-2 pb-1 pt-3 @max-2xl:block">
                      {/* Keep the day summary visible while the table scrolls horizontally. */}
                      <div className="sticky left-2 inline-flex flex-col items-start gap-x-4 gap-y-0.5 sm:flex-row sm:flex-wrap sm:items-baseline">
                        <span className="font-mono text-xs font-bold uppercase tracking-[0.14em]">
                          {group.date ? formatDateOnlyCompactAR(group.date) : "Sin fecha"}
                        </span>
                        {group.date && dayBalances?.[group.date] && (
                          <span className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                            <span className="font-mono text-[10px] uppercase tracking-[0.14em] text-muted-foreground">
                              {dayBalances[group.date].future === false ? "Saldo del día" : dayBalances[group.date].future === true ? "Saldo futuro · no es saldo actual" : "Saldo de la fecha · podría ser futuro"}
                            </span>
                            {hasArs && (
                              <span className="privacy-sensitive font-mono text-xs tabular-nums">
                                {dayBalances[group.date].partial_ars && "Parcial · "}{new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(dayBalances[group.date].ars)}
                              </span>
                            )}
                            {hasUsd && (
                              <span className="privacy-sensitive font-mono text-xs tabular-nums">
                                {dayBalances[group.date].partial_usd && "Parcial · "}{new Intl.NumberFormat("es-AR", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(dayBalances[group.date].usd)}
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
                    // Under @2xl, reorder the row as a compact card.
                    "@max-2xl:grid @max-2xl:grid-cols-[auto_minmax(0,1fr)_auto] @max-2xl:items-center @max-2xl:gap-x-3 @max-2xl:gap-y-1 @max-2xl:px-2 @max-2xl:py-2.5",
                    transaction.is_projected && "border-l-[3px] border-l-foreground/50 opacity-60",
                  )}
                  onPointerEnter={() => void loadTransactionDetailsModal()}
                  onClick={() => { void loadTransactionDetailsModal(); setSelectedTransaction(transaction) }}
                >
                  <TableCell className="px-2 text-center @max-2xl:hidden" onClick={(e) => e.stopPropagation()}>
                    <Checkbox 
                      checked={visibleSelectedIds.has(transaction.id)}
                      onCheckedChange={() => toggleOne(transaction.id)}
                      disabled={transaction.is_account_opening_balance || Boolean(transaction.operation_id) || uncertainIds.has(transaction.id)}
                      aria-label="Seleccionar transacción"
                    />
                  </TableCell>
                  <TableCell className="font-mono text-xs tabular-nums @max-2xl:col-start-1 @max-2xl:row-start-1">
                    {transaction.transaction_date ? formatDateTimeInTZ(transaction.transaction_occurred_at || transaction.transaction_date, timezone, { timeFormat, includeYear: false }) : "Sin fecha"}
                  </TableCell>
                  <TableCell className="privacy-sensitive whitespace-normal wrap-anywhere text-sm font-medium max-w-[300px] @max-2xl:col-start-2 @max-2xl:col-span-2 @max-2xl:row-start-1 @max-2xl:min-w-0 @max-2xl:max-w-none">
                    {transaction.description}
                    {partialBadges[transaction.id]?.map((currency) => (
                      <span key={currency} className="ml-1.5 inline-flex items-center border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 font-mono text-[0.6rem] font-bold text-destructive">
                        Saldo acumulado actual del dashboard parcial · {currency}
                      </span>
                    ))}
                    {periodBadges[transaction.id]?.map((label) => (
                      <span key={label} className="ml-1.5 inline-flex items-center border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 font-mono text-[0.6rem] font-bold text-destructive">
                        Dashboard parcial · {label}
                      </span>
                    ))}
                    {transaction.is_projected && (
                      <span className="ml-1.5 inline-flex items-center gap-1 border border-foreground/40 bg-muted px-1.5 py-0.5 font-mono text-[0.6rem] font-bold text-foreground">
                        ● Proy.
                      </span>
                    )}
                    {!transaction.is_account_opening_balance && isGeneratedInvestmentTransfer(transaction) && (
                      <span className="ml-1.5 inline-flex items-center border border-destructive/40 bg-destructive/10 px-1.5 py-0.5 font-mono text-[0.6rem] font-bold text-destructive">
                        Auto-generada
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
                    {formatCurrency(transactionFxDisplay(transaction).ars)}
                  </TableCell>
                  <TableCell className="hidden @7xl:table-cell privacy-sensitive text-right font-mono text-xs tabular-nums text-muted-foreground @7xl:text-[13px]">
                    {formatCurrency(transactionFxDisplay(transaction).usd_oficial, "USD")}
                  </TableCell>
                  <TableCell className="hidden @7xl:table-cell privacy-sensitive text-right font-mono text-xs tabular-nums text-muted-foreground @7xl:text-[13px]">
                    {formatCurrency(transactionFxDisplay(transaction).usd_crypto, "USD")}
                  </TableCell>
                  <TableCell className="hidden @7xl:table-cell">
                    {transaction.account ? (
                      <Badge variant="outline" className={cn("text-[10px] h-5 max-w-[90px] justify-start font-normal", ACCOUNT_TYPE_BADGE_CLASS)}>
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
                          {transaction.operation_id ? <DropdownMenuItem onClick={(event) => { event.stopPropagation(); router.push(transaction.account?.type === "investment" ? `/activos/${transaction.account_id}` : transaction.destination_account?.type === "investment" ? `/activos/${transaction.destination_account_id}` : "/activos") }}>Revisar operación completa en Activos</DropdownMenuItem> : <>
                          <DropdownMenuItem
                            onPointerEnter={() => void loadTransactionForm()}
                            onFocus={() => void loadTransactionForm()}
                            onClick={(e) => { e.stopPropagation(); void loadTransactionForm(); setEditingTransaction(transaction) }}
                          >
                            <Pencil className="mr-2 h-4 w-4" />
                            Editar
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            className="text-destructive focus:text-destructive"
                            disabled={uncertainIds.has(transaction.id)}
                            onClick={(e) => { e.stopPropagation(); setDeletingTransaction(transaction) }}
                          >
                            <Trash2 className="mr-2 h-4 w-4" />
                            Eliminar
                          </DropdownMenuItem>
                          </>}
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
            <AlertDialogAction onClick={handleDeleteConfirm} disabled={deleteLoading || (deletingTransaction !== null && uncertainIds.has(deletingTransaction.id))}>
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={showBulkDeleteDialog} onOpenChange={setShowBulkDeleteDialog}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar {visibleSelectedIds.size} transacciones?</AlertDialogTitle>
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
        <Suspense fallback={null}>
          <TransactionForm
            open
            onOpenChange={(open) => !open && setEditingTransaction(null)}
            categories={categories}
            accounts={accounts}
            transaction={editingTransaction}
            exchangeRates={exchangeRates}
          />
        </Suspense>
      )}

      {selectedTransaction && (
        <Suspense fallback={null}>
          <TransactionDetailsModal
            transaction={selectedTransaction}
            open
            onOpenChange={(open) => !open && setSelectedTransaction(null)}
            largeAmountThreshold={largeAmountThreshold}
          />
        </Suspense>
      )}
    </>
  )
}

interface TransactionsFiltersProps {
  categories: Category[]
  profiles: Profile[]
  accounts: Account[]
  householdYear: number
  showProjected: boolean
  resultCount: number
}

/** Delay navigation while the user types. */
const SEARCH_DEBOUNCE_MS = 350

// Parse YYYY-MM-DD as a local date without UTC conversion.
function parseDateOnly(dateStr: string): Date {
  const [year, month, day] = dateStr.split("-").map(Number)
  return new Date(year, month - 1, day)
}

// Format a Date for YYYY-MM-DD URL parameters.
function formatDateOnlyForURL(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

// Format YYYY-MM-DD as DD/MM/YY for the button.
function formatDateOnlyCompact(dateStr: string): string {
  const [year, month, day] = dateStr.split("-")
  return `${day}/${month}/${year.slice(2)}`
}

const MONTHS = [
  { value: "1", label: "Enero" },
  { value: "2", label: "Febrero" },
  { value: "3", label: "Marzo" },
  { value: "4", label: "Abril" },
  { value: "5", label: "Mayo" },
  { value: "6", label: "Junio" },
  { value: "7", label: "Julio" },
  { value: "8", label: "Agosto" },
  { value: "9", label: "Septiembre" },
  { value: "10", label: "Octubre" },
  { value: "11", label: "Noviembre" },
  { value: "12", label: "Diciembre" },
]

const TYPE_LABELS: Record<string, string> = {
  expense: "Gastos",
  income: "Ingresos",
  transfer: "Transferencias",
}

/** Filters shown in the disclosure panel rather than the main bar. */
const ADVANCED_KEYS = ["type", "category", "account", "createdBy", "updatedBy"] as const

/** Labeled field in the disclosure panel. */
function FilterField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1.5">
      <span className="tri-label">{label}</span>
      {children}
    </label>
  )
}

/** Removable summary of an active filter. */
function ActiveChip({ label, value, onRemove, pending }: { label: string; value: string; onRemove: () => void; pending: boolean }) {
  return (
    <span className="inline-flex items-center gap-1.5 border border-border bg-muted/40 py-1 pl-2 pr-1 text-xs">
      <span className="font-mono uppercase tracking-[0.12em] text-muted-foreground">{label}</span>
      <span className="max-w-[12rem] truncate">{value}</span>
      <Button unstyled size="icon-sm" pending={pending}
        type="button"
        onClick={onRemove}
        disabled={pending}
        aria-label={`Quitar filtro ${label}: ${value}`}
        className="flex h-4 w-4 shrink-0 items-center justify-center text-muted-foreground transition-colors hover:text-foreground"
      >
        <X className="h-3 w-3" />
      </Button>
    </span>
  )
}

export function TransactionsFilters({
  categories,
  profiles,
  accounts,
  householdYear,
  showProjected,
  resultCount,
}: TransactionsFiltersProps) {
  const router = useRouter()
  const searchParams = useSearchParams()
  const [datePickerOpen, setDatePickerOpen] = useState(false)
  const [isPending, startTransition] = useTransition()

  const currentYear = searchParams.get("year") || householdYear.toString()
  const currentMonth = searchParams.get("month") || ""
  const currentType = searchParams.get("type") || ""
  const currentCategory = searchParams.get("category") || ""
  const currentCreatedBy = searchParams.get("createdBy") || ""
  const currentUpdatedBy = searchParams.get("updatedBy") || ""
  const currentAccount = searchParams.get("account") || ""
  const currentDateFrom = searchParams.get("dateFrom") || ""
  const currentDateTo = searchParams.get("dateTo") || ""
  const currentSearch = searchParams.get("q") || ""

  const hasDateRange = !!(currentDateFrom || currentDateTo)

  // Keep typing local; update the URL after a short delay.
  const [searchDraft, setSearchDraft] = useState(currentSearch)
  const lastPushedSearch = useRef(currentSearch)

  // Resync the draft after external URL changes, including back navigation.
  useEffect(() => {
    if (currentSearch !== lastPushedSearch.current) {
      lastPushedSearch.current = currentSearch
      setSearchDraft(currentSearch)
    }
  }, [currentSearch])

  const advancedCount = ADVANCED_KEYS.filter((key) => searchParams.get(key)).length
  const [advancedOpen, setAdvancedOpen] = useState(advancedCount > 0)

  function pushParams(mutate: (params: URLSearchParams) => void) {
    const params = new URLSearchParams(searchParams.toString())
    params.delete("after")
    params.delete("page")
    mutate(params)
    const query = params.toString()
    startTransition(() => {
      router.push(query ? `/transacciones?${query}` : "/transacciones")
    })
  }

  // Debounced search navigation.
  useEffect(() => {
    if (searchDraft === lastPushedSearch.current) return
    const timer = setTimeout(() => {
      lastPushedSearch.current = searchDraft
      pushParams((params) => {
        if (searchDraft.trim()) params.set("q", searchDraft.trim())
        else params.delete("q")
      })
    }, SEARCH_DEBOUNCE_MS)
    return () => clearTimeout(timer)
    // `pushParams` changes each render; this effect depends only on the draft.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft])

  function updateFilter(key: string, value: string) {
    pushParams((params) => {
      if (value && value !== "all") params.set(key, value)
      else params.delete(key)
      // Changing year or month clears the explicit date range.
      if (key === "year" || key === "month") {
        params.delete("dateFrom")
        params.delete("dateTo")
      }
    })
  }

  function handleDateRangeSelect(range: DateRange | undefined) {
    if (range?.to) setDatePickerOpen(false)
    pushParams((params) => {
      if (range?.from) params.set("dateFrom", formatDateOnlyForURL(range.from))
      else params.delete("dateFrom")
      if (range?.to) params.set("dateTo", formatDateOnlyForURL(range.to))
      else params.delete("dateTo")
    })
  }

  function handleToggleProjected() {
    pushParams((params) => {
      if (showProjected) params.delete("showProjected")
      else params.set("showProjected", "true")
    })
  }

  function clearFilters() {
    lastPushedSearch.current = ""
    setSearchDraft("")
    setAdvancedOpen(false)
    startTransition(() => router.push("/transacciones"))
  }

  const dateRangeValue: DateRange | undefined = currentDateFrom
    ? { from: parseDateOnly(currentDateFrom), to: currentDateTo ? parseDateOnly(currentDateTo) : undefined }
    : undefined

  let dateRangeLabel = "Fechas"
  if (currentDateFrom && currentDateTo) {
    dateRangeLabel = `${formatDateOnlyCompact(currentDateFrom)} – ${formatDateOnlyCompact(currentDateTo)}`
  } else if (currentDateFrom) {
    dateRangeLabel = `Desde ${formatDateOnlyCompact(currentDateFrom)}`
  }

  const activeChips = useMemo(() => {
    const chips: Array<{ key: string; label: string; value: string }> = []
    if (currentSearch) chips.push({ key: "q", label: "Busca", value: currentSearch })
    if (currentMonth) {
      const month = MONTHS.find((m) => m.value === currentMonth)
      if (month) chips.push({ key: "month", label: "Mes", value: month.label })
    }
    if (hasDateRange) chips.push({ key: "dateRange", label: "Fechas", value: dateRangeLabel })
    if (currentType) chips.push({ key: "type", label: "Tipo", value: TYPE_LABELS[currentType] ?? currentType })
    if (currentCategory) {
      const category = categories.find((c) => c.id === currentCategory)
      if (category) chips.push({ key: "category", label: "Categoría", value: category.name })
    }
    if (currentAccount) {
      const account = accounts.find((a) => a.id === currentAccount)
      if (account) chips.push({ key: "account", label: "Cuenta", value: account.name })
    }
    if (currentCreatedBy) {
      const profile = profiles.find((p) => p.id === currentCreatedBy)
      if (profile) chips.push({ key: "createdBy", label: "Creador", value: profile.full_name })
    }
    if (currentUpdatedBy) {
      const profile = profiles.find((p) => p.id === currentUpdatedBy)
      if (profile) chips.push({ key: "updatedBy", label: "Editor", value: profile.full_name })
    }
    if (showProjected) chips.push({ key: "showProjected", label: "Incluye", value: "Proyecciones" })
    return chips
  }, [
    currentSearch, currentMonth, hasDateRange, dateRangeLabel, currentType, currentCategory,
    currentAccount, currentCreatedBy, currentUpdatedBy, showProjected, categories, accounts, profiles,
  ])

  function removeChip(key: string) {
    if (key === "q") {
      lastPushedSearch.current = ""
      setSearchDraft("")
    }
    pushParams((params) => {
      if (key === "dateRange") {
        params.delete("dateFrom")
        params.delete("dateTo")
      } else {
        params.delete(key)
      }
    })
  }

  const years = Array.from({ length: 5 }, (_, i) => {
    const year = householdYear - i
    return { value: year.toString(), label: year.toString() }
  })

  return (
    <div className="space-y-3">
      {/* Main bar: search and period */}
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder="Buscar por descripción, categoría, cuenta o persona..."
            aria-label="Buscar transacciones"
            className="h-9 pl-9 pr-9"
          />
          {isPending && (
            <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select value={currentYear} onValueChange={(v) => updateFilter("year", v)} disabled={hasDateRange}>
            <SelectTrigger className="h-9 w-[86px] shrink-0" aria-label="Año">
              <SelectValue placeholder="Año" />
            </SelectTrigger>
            <SelectContent>
              {years.map((year) => (
                <SelectItem key={year.value} value={year.value}>{year.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select value={currentMonth || "all"} onValueChange={(v) => updateFilter("month", v)} disabled={hasDateRange}>
            <SelectTrigger className="h-9 w-[132px] shrink-0" aria-label="Mes">
              <SelectValue placeholder="Mes" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Todo el año</SelectItem>
              {MONTHS.map((month) => (
                <SelectItem key={month.value} value={month.value}>{month.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Popover open={datePickerOpen} onOpenChange={setDatePickerOpen}>
            <PopoverTrigger asChild>
              <Button
                variant={hasDateRange ? "default" : "outline"}
                size="sm"
                className="h-9 shrink-0 gap-1.5 font-normal"
              >
                <CalendarIcon className="h-3.5 w-3.5 shrink-0" />
                <span className="truncate">{dateRangeLabel}</span>
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="range"
                selected={dateRangeValue}
                onSelect={handleDateRangeSelect}
                numberOfMonths={2}
                captionLayout="label"
              />
            </PopoverContent>
          </Popover>

          <Button
            type="button"
            variant={advancedOpen ? "secondary" : "outline"}
            size="sm"
            onClick={() => setAdvancedOpen((open) => !open)}
            aria-expanded={advancedOpen}
            className="h-9 shrink-0 gap-1.5"
          >
            <SlidersHorizontal className="h-3.5 w-3.5" />
            Filtros
            {advancedCount > 0 && (
              <span className="ml-0.5 border border-current px-1 font-mono text-[10px] leading-4">
                {advancedCount}
              </span>
            )}
          </Button>
        </div>
      </div>

      {/* Detail filters in a disclosure panel */}
      {advancedOpen && (
        <div className="grid gap-3 border border-border bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          <FilterField label="Tipo">
            <Select value={currentType || "all"} onValueChange={(v) => updateFilter("type", v)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Todos" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos</SelectItem>
                <SelectItem value="expense">Gastos</SelectItem>
                <SelectItem value="income">Ingresos</SelectItem>
                <SelectItem value="transfer">Transferencias</SelectItem>
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Categoría">
            <Select value={currentCategory || "all"} onValueChange={(v) => updateFilter("category", v)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Todas" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {categories.map((category) => (
                  <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Cuenta">
            <Select value={currentAccount || "all"} onValueChange={(v) => updateFilter("account", v)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Todas" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todas</SelectItem>
                {accounts.map((account) => (
                  <SelectItem key={account.id} value={account.id}>
                    {account.name}{!account.is_active ? " (inactiva)" : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Creador">
            <Select value={currentCreatedBy || "all"} onValueChange={(v) => updateFilter("createdBy", v)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Cualquiera" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Cualquiera</SelectItem>
                {profiles.map((profile) => (
                  <SelectItem key={profile.id} value={profile.id}>{profile.full_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>

          <FilterField label="Editor">
            <Select value={currentUpdatedBy || "all"} onValueChange={(v) => updateFilter("updatedBy", v)}>
              <SelectTrigger className="h-9 w-full"><SelectValue placeholder="Cualquiera" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Cualquiera</SelectItem>
                {profiles.map((profile) => (
                  <SelectItem key={profile.id} value={profile.id}>{profile.full_name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        </div>
      )}

      {/* Summary of the active filter set */}
      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
        <span className="tri-label shrink-0">
          {resultCount} {resultCount === 1 ? "registro" : "registros"} en esta página
        </span>

        {activeChips.length > 0 && <span className="text-muted-foreground/40">·</span>}

        {activeChips.map((chip) => (
          <ActiveChip
            key={chip.key}
            label={chip.label}
            value={chip.value}
            pending={isPending}
            onRemove={() => (chip.key === "showProjected" ? handleToggleProjected() : removeChip(chip.key))}
          />
        ))}

        <div className="flex w-full flex-wrap items-center gap-2 sm:ml-auto sm:w-auto sm:flex-nowrap">
          <Button
            type="button"
            variant={showProjected ? "secondary" : "ghost"}
            size="sm"
            onClick={handleToggleProjected}
            pending={isPending}
            className="h-8 gap-1.5"
          >
            <CalendarClock className="h-3.5 w-3.5" />
            {showProjected ? "Ocultar proyecciones" : "Mostrar proyecciones"}
          </Button>

          {activeChips.length > 0 && (
            <Button type="button" variant="ghost" size="sm" onClick={clearFilters} pending={isPending} className="h-8">
              <X className="mr-1 h-3.5 w-3.5" />
              Limpiar
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
