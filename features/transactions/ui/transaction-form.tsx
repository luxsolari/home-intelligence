"use client"

import Link from "next/link"
import { useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react"
import { Button, Input, Label, Textarea, LoadingOverlay } from "@/components/ui/form-basics"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { createTransaction, updateTransaction } from "@/features/transactions/actions"
import { getAccountsWithBalances } from "@/features/accounts/actions"
import { getInvestmentOverview } from "@/features/investments/actions/portfolio"
import { toast } from "@/lib/toast"
import { normalizeDateOnly, getDateOnlyInTZ, getTimeHHmmInTZ, parseDateOnlyToLocalDate } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/preferences"
import { AmountInput, MultiCurrencyAmounts } from "@/components/financial/money-inputs"
import { CalendarClock, Plus } from "lucide-react"
import type { Account, Category, ExchangeRate, Transaction, TransactionType } from "@/lib/types"
import { deriveTransferDestinationAmount, matchesTransferCounterparty } from "@/lib/money-utils"
import { getUserSelectableTransactionCategories } from "@/features/investments/rules"

const RATE_LABELS: Record<string, string> = {
  usd_oficial: "Oficial",
  usd_crypto: "Crypto",
  usd_tarjeta: "Tarjeta",
  usd_mep: "MEP",
}

type InvestmentCash = Record<string, { ars: number; usd: number }>

// The list unmounts the whole form on close. Keep unresolved attempts alive
// for this page lifetime, independently for creates and each edit target.
const attempts = new Map<string, { pending: boolean; uncertain: boolean }>()
const attemptListeners = new Set<() => void>()
let attemptVersion = 0
function updateAttempt(key: string, patch: Partial<{ pending: boolean; uncertain: boolean }>) {
  attempts.set(key, { pending: false, uncertain: false, ...attempts.get(key), ...patch })
  attemptVersion++
  attemptListeners.forEach(listener => listener())
}
function subscribeAttempts(listener: () => void) {
  attemptListeners.add(listener)
  return () => { attemptListeners.delete(listener) }
}

function formatAccountMoney(amount: number, currency: Account["currency"]) {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount)
}

function AccountBalanceHint({
  account,
  balances,
  investmentCash,
  id,
}: {
  account: Account
  balances: Record<string, number> | null
  investmentCash: InvestmentCash | null
  id: string
}) {
  if (account.type === "investment") {
    const cash = investmentCash?.[account.id]
    return (
      <p id={id} className="privacy-sensitive text-[11px] text-muted-foreground">
        Efectivo actual: {investmentCash === null
          ? "consultando…"
          : cash
            ? `${formatAccountMoney(cash.ars, "ARS")} ARS · ${formatAccountMoney(cash.usd, "USD")} USD`
            : "no disponible"}
      </p>
    )
  }

  const balance = balances?.[account.id]
  const label = account.type === "credit_card" && balance != null
    ? balance < 0 ? "Deuda actual" : balance > 0 ? "Crédito a favor" : "Saldo actual"
    : "Saldo actual"
  return (
    <p id={id} className="privacy-sensitive text-[11px] text-muted-foreground">
      {label} ({account.currency}): {balances === null
        ? "consultando…"
        : balance == null
          ? "no disponible"
          : formatAccountMoney(account.type === "credit_card" ? Math.abs(balance) : balance, account.currency)}
    </p>
  )
}

interface TransactionFormProps {
  open: boolean
  warnOnUnsavedChanges?: boolean
  onOpenChange: (open: boolean) => void
  categories: Category[]
  accounts?: Account[]
  transaction?: Omit<Transaction, "category" | "transaction_date"> & { transaction_date: string | null; category: { id: string; name: string } | null }
  customAction?: (id: string | null, formData: FormData) => Promise<{ success: boolean; error?: string }>
  mode?: "confirm-projection"
  exchangeRates?: ExchangeRate[]
}

function createStorageState(attemptKey: string, customAction: TransactionFormProps["customAction"]) {
  let status: "waiting" | "ready" | "failed" = "waiting"
  const listeners = new Set<() => void>()
  const setStatus = (next: typeof status) => {
    status = next
    listeners.forEach(listener => listener())
  }
  return {
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener) } },
    snapshot: () => status,
    load: () => {
      if (customAction) return
      try {
        if (sessionStorage.getItem(`transaction-attempt:${attemptKey}`) !== null) updateAttempt(attemptKey, { uncertain: true })
        setStatus("ready")
      } catch {
        setStatus("failed")
      }
    },
    fail: () => setStatus("failed"),
  }
}

export function TransactionForm(props: TransactionFormProps) {
  // Subscribe even when the dialog fields are not mounted.
  useSyncExternalStore(subscribeAttempts, () => attemptVersion, () => 0)
  const attemptKey = props.transaction?.id ? `edit:${props.transaction.id}` : "create"
  const attempt = attempts.get(attemptKey)
  // Keep storage readiness external to React state: a new key starts blocked
  // until its marker has been read, including on remount and during hydration.
  const storage = useMemo(() => createStorageState(attemptKey, props.customAction), [attemptKey, props.customAction])
  const storageStatus = useSyncExternalStore(storage.subscribe, storage.snapshot, () => "waiting" as const)
  useLayoutEffect(() => {
    storage.load()
  }, [storage])
  const storageFailed = storageStatus === "failed"
  const uncertainCreate = !!attempt?.uncertain && !props.transaction
  const setUncertainCreate = (value: boolean) => updateAttempt("create", { uncertain: value })
  const uncertainEdits = props.transaction?.id ? { [props.transaction.id]: !!attempt?.uncertain } : {}
  const setUncertainEdits: React.Dispatch<React.SetStateAction<Record<string, boolean>>> = value => {
    const next = typeof value === "function" ? value(uncertainEdits) : value
    for (const [id, uncertain] of Object.entries(next)) updateAttempt(`edit:${id}`, { uncertain })
  }
  // DialogContent unmounts its fields on close; the in-flight lock must outlive them.
  const submittingRef = useRef(false)
  const [isLoading, setIsLoading] = useState(false)
  const session = useRef({ open: props.open, version: 0 })
  useLayoutEffect(() => {
    if (session.current.open !== props.open) {
      session.current = { open: props.open, version: session.current.version + 1 }
    }
  }, [props.open])
  useLayoutEffect(() => {
    session.current.open = props.open
    return () => { session.current.open = false }
  }, [props.open])
  return (
    <Dialog warnOnUnsavedChanges={props.warnOnUnsavedChanges} open={props.open} onOpenChange={props.onOpenChange}>
      <DialogContent className="app-privacy-scope sm:max-w-xl">
        {props.transaction?.operation_id ? <>
          <DialogHeader><DialogTitle>Operación de Activos</DialogTitle><DialogDescription>Esta transferencia incluye comisiones. Revisá todos sus movimientos juntos para conservar los saldos.</DialogDescription></DialogHeader>
          <Link href="/activos" className="text-sm underline underline-offset-4">Revisar la operación completa en Activos</Link>
        </> : <TransactionFormFields key={props.transaction?.id ?? "new"} {...props} attemptKey={attemptKey} storageReady={storageStatus === "ready"} storageFailed={storageFailed} setStorageFailed={storage.fail} uncertainCreate={uncertainCreate} setUncertainCreate={setUncertainCreate} uncertainEdits={uncertainEdits} setUncertainEdits={setUncertainEdits} submittingRef={submittingRef} isLoading={isLoading || (!props.customAction && !!attempt?.pending)} setIsLoading={setIsLoading} session={session} />}
      </DialogContent>
    </Dialog>
  )
}

function TransactionFormFields({ open, onOpenChange, categories, accounts = [], transaction, customAction, mode, exchangeRates, attemptKey, storageReady, storageFailed, setStorageFailed, uncertainCreate, setUncertainCreate, uncertainEdits, setUncertainEdits, submittingRef, isLoading, setIsLoading, session }: TransactionFormProps & { attemptKey: string; storageReady: boolean; storageFailed: boolean; setStorageFailed: (value: boolean) => void; uncertainCreate: boolean; setUncertainCreate: (value: boolean) => void; uncertainEdits: Record<string, boolean>; setUncertainEdits: React.Dispatch<React.SetStateAction<Record<string, boolean>>>; submittingRef: React.RefObject<boolean>; isLoading: boolean; setIsLoading: (value: boolean) => void; session: React.RefObject<{ open: boolean; version: number }> }) {
  const isConfirmProjection = mode === "confirm-projection"
  const [acknowledged, setAcknowledged] = useState(false)
  const [selectedType, setSelectedType] = useState<TransactionType>(transaction?.transaction_type || "expense")
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(transaction?.category_id || "")
  const [transferDirection, setTransferDirection] = useState<"entrada" | "salida" | null>(transaction?.transfer_direction || null)
  const [accountId, setSelectedAccountId] = useState<string>(transaction?.account_id || "")
  const [destinationAccountId, setSelectedDestinationAccountId] = useState<string>(transaction?.destination_account_id || "")
  const [accountBalances, setAccountBalances] = useState<Record<string, number> | null>(null)
  const [investmentCash, setInvestmentCash] = useState<InvestmentCash | null>(null)

  const isEditing = !!transaction
  const uncertainEdit = !!transaction?.id && !!uncertainEdits[transaction.id]

  const filteredCategories = getUserSelectableTransactionCategories(
    categories,
    selectedType,
    transaction?.category_id ?? null,
  )

  const selectedTransferCategory = useMemo(
    () => categories.find((category) => category.id === selectedCategoryId && category.type === "transfer"),
    [categories, selectedCategoryId],
  )

  const selectedCategory = useMemo(
    () => categories.find((c) => c.id === selectedCategoryId),
    [categories, selectedCategoryId],
  )

  const linkedAccountType = selectedCategory?.links_to_account_type ?? null
  const linkedDestinationAccountType = selectedCategory?.links_to_destination_account_type ?? null
  const availableAccounts = linkedAccountType
    ? accounts.filter((a) => (a.is_active || a.id === transaction?.account_id) && a.type === linkedAccountType)
    : accounts.filter((a) => {
        const isActiveOrExisting = a.is_active || a.id === transaction?.account_id
        if (!matchesTransferCounterparty(a.type, linkedDestinationAccountType)) return false
        // Portfolio cash is managed in /activos; use it here only for transfers.
        if (a.type === "investment" && selectedType !== "transfer") return false
        return isActiveOrExisting
      })

  const selectedAccountId = availableAccounts.some((account) => account.id === accountId) ? accountId : ""
  if (accountId !== selectedAccountId) setSelectedAccountId(selectedAccountId)

  const availableDestinationAccounts = accounts.filter((a) => {
    const isActiveOrExisting = a.is_active || a.id === transaction?.destination_account_id
    if (!isActiveOrExisting || a.id === selectedAccountId) return false
    if (linkedDestinationAccountType) return a.type === linkedDestinationAccountType
    if (!matchesTransferCounterparty(a.type, linkedAccountType)) return false
    return true
  })

  // Card-payment expenses can also credit a destination account.
  const isInternalTransfer = !!selectedCategory?.is_internal_transfer
  const selectedDestinationAccountId = isInternalTransfer && availableDestinationAccounts.some((account) => account.id === destinationAccountId)
    ? destinationAccountId
    : ""
  if (destinationAccountId !== selectedDestinationAccountId) setSelectedDestinationAccountId(selectedDestinationAccountId)

  const originAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId),
    [accounts, selectedAccountId],
  )
  const destinationAccount = useMemo(
    () => accounts.find((a) => a.id === selectedDestinationAccountId),
    [accounts, selectedDestinationAccountId],
  )
  const needsInvestmentCash = originAccount?.type === "investment" || destinationAccount?.type === "investment"

  useEffect(() => {
    if (!open) return
    let cancelled = false
    getAccountsWithBalances()
      .then((result) => {
        if (!cancelled) setAccountBalances(result.success ? result.balances : {})
      })
      .catch(() => {
        if (!cancelled) setAccountBalances({})
      })
    return () => { cancelled = true }
  }, [open])

  useEffect(() => {
    if (!open) return
    if (!needsInvestmentCash || investmentCash !== null) return
    let cancelled = false
    getInvestmentOverview()
      .then((result) => {
        if (!cancelled) setInvestmentCash(result.success && result.data
          ? Object.fromEntries(result.data.accounts.map((summary) => [
              summary.account.id,
              { ars: summary.cash_ars, usd: summary.cash_usd },
            ]))
          : {})
      })
      .catch(() => {
        if (!cancelled) setInvestmentCash({})
      })
    return () => { cancelled = true }
  }, [open, needsInvestmentCash, investmentCash])
  const originCurrency = isInternalTransfer ? (originAccount?.currency ?? null) : null
  const destinationCurrency = isInternalTransfer ? (destinationAccount?.currency ?? null) : null
  const isCrossCurrency = isInternalTransfer && !!originCurrency && !!destinationCurrency && originCurrency !== destinationCurrency

  const [primaryRateType, setPrimaryRateType] = useState<string>("usd_oficial")
  const savedOriginCurrency = accounts.find((account) => account.id === transaction?.account_id)?.currency
  const savedOriginAmount = Math.abs(Number(savedOriginCurrency === "ARS" ? transaction?.amount_ars : transaction?.amount_usd_oficial)) || 0
  const savedPrimaryAmount = Math.abs(Number(savedOriginCurrency === "ARS" ? transaction?.amount_usd_oficial : transaction?.amount_ars)) || 0
  const savedSecondaryAmount = savedOriginCurrency === "ARS" ? Math.abs(Number(transaction?.amount_usd_crypto)) || 0 : 0
  const [originDraft, setOriginAmount] = useState<string | null>(null)
  const originAmount = originDraft ?? (savedOriginAmount ? String(savedOriginAmount) : "")
  // Primary-rate amounts: amount_usd_oficial for ARS→USD, amount_ars for USD→ARS.
  const [primaryAmounts, setPrimaryAmounts] = useState<Record<string, string>>({})
  const [primaryManualRates, setPrimaryManualRates] = useState<Set<string>>(() => new Set())
  // Secondary ARS→USD rate writes amount_usd_crypto.
  const [secondaryRateType, setSecondaryRateType] = useState<string>("usd_crypto")
  const [secondaryAmounts, setSecondaryAmounts] = useState<Record<string, string>>({})
  const [secondaryManualRates, setSecondaryManualRates] = useState<Set<string>>(() => new Set())

  const isCrossCurrencyArsToUsd = isCrossCurrency && originCurrency === "ARS" && destinationCurrency === "USD"
  const primaryRate = (exchangeRates ?? []).find((r) => r.rate_type === primaryRateType) ?? null
  const secondaryRate = (exchangeRates ?? []).find((r) => r.rate_type === secondaryRateType) ?? null

  // Saved amounts remain defaults until the origin draft is edited.
  const hasSavedPrimaryAmount = originDraft === null && primaryRateType === "usd_oficial" && savedPrimaryAmount > 0
  const hasSavedSecondaryAmount = originDraft === null && secondaryRateType === "usd_crypto" && savedSecondaryAmount > 0
  const primaryAmount = primaryAmounts[primaryRateType]
    ?? (hasSavedPrimaryAmount ? String(savedPrimaryAmount) : isCrossCurrency ? deriveTransferDestinationAmount(originAmount, originCurrency, primaryRate) : "")
  const isPrimaryManual = primaryManualRates.has(primaryRateType) || hasSavedPrimaryAmount
  const secondaryAmount = secondaryAmounts[secondaryRateType]
    ?? (hasSavedSecondaryAmount ? String(savedSecondaryAmount) : isCrossCurrencyArsToUsd ? deriveTransferDestinationAmount(originAmount, "ARS", secondaryRate) : "")
  const isSecondaryManual = secondaryManualRates.has(secondaryRateType) || hasSavedSecondaryAmount

  const initialTransferDeducting =
    transaction?.transaction_type === "transfer"
      ? !!transaction.is_balance_deducting
      : !!selectedTransferCategory?.balance_deducting_default

  const [isBalanceDeducting, setIsBalanceDeducting] = useState(initialTransferDeducting)

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (submittingRef.current || (!customAction && (!storageReady || storageFailed || attempts.get(attemptKey)?.pending))) return
    const ordinaryCreate = !customAction && !isEditing
    const ordinaryEdit = !customAction && !!transaction?.id
    if (!customAction && (ordinaryCreate ? uncertainCreate : uncertainEdit) && !acknowledged) return
    submittingRef.current = true
    const submittedSession = session.current.version
    const form = event.currentTarget
    const formData = new FormData(form)
    setIsLoading(true)
    let ordinaryDispatched = false
    try {
      if (isInternalTransfer && originCurrency && destinationCurrency) {
        if (isCrossCurrency) {
          if ((parseFloat(originAmount) || 0) === 0) {
            toast({ title: "Falta el monto origen", description: `Ingresá el monto ${originCurrency} que salió de la cuenta origen.`, variant: "destructive" })
            return
          }
          if (isCrossCurrencyArsToUsd) {
            if ((parseFloat(primaryAmount) || 0) === 0 && (parseFloat(secondaryAmount) || 0) === 0) {
              toast({ title: "Falta el monto destino", description: "Ingresá al menos un monto USD (Oficial o Crypto).", variant: "destructive" })
              return
            }
          } else {
            if ((parseFloat(primaryAmount) || 0) === 0) {
              toast({ title: "Falta el monto destino", description: `Ingresá el monto ${destinationCurrency} que llegó a la cuenta destino.`, variant: "destructive" })
              return
            }
          }
        } else {
          const amount = originCurrency === "ARS"
            ? parseFloat(formData.get("amount_ars") as string) || 0
            : parseFloat(formData.get("amount_usd_oficial") as string) || 0
          if (amount === 0) {
            toast({ title: "Falta el monto", description: "Ingresá el monto de la transferencia.", variant: "destructive" })
            return
          }
        }
      }

      // Append select and state values to formData (Radix Select components don't auto-register)
      formData.append("transaction_type", selectedType)
      formData.append("category_id", selectedCategoryId || "")
      if (selectedType === "transfer" && transferDirection) {
        formData.append("transfer_direction", transferDirection)
      }
      if (isBalanceDeducting !== undefined) {
        formData.append("is_balance_deducting", isBalanceDeducting ? "true" : "false")
      }
      if (selectedAccountId) {
        formData.append("account_id", selectedAccountId)
      }
      if (isInternalTransfer && selectedDestinationAccountId) {
        formData.append("destination_account_id", selectedDestinationAccountId)
      }

      if (!customAction) {
        try { sessionStorage.setItem(`transaction-attempt:${attemptKey}`, "1") }
        catch { setStorageFailed(true); return }
      }
      let result: { success: boolean; error?: string; pending?: boolean }
      if (customAction) {
        result = await customAction(transaction?.id ?? null, formData)
      } else if (isEditing && transaction?.id) {
        setAcknowledged(false)
        ordinaryDispatched = true
        updateAttempt(attemptKey, { pending: true })
        result = await updateTransaction(transaction.id, formData)
      } else {
        // The existing action does not distinguish validation errors from a
        // lost insert response. A returned error cannot establish non-commit.
        setAcknowledged(false)
        ordinaryDispatched = true
        updateAttempt(attemptKey, { pending: true })
        result = await createTransaction(formData)
      }

      if (result.success && !customAction) {
        try { sessionStorage.removeItem(`transaction-attempt:${attemptKey}`) } catch { /* stale warning is safer than losing it */ }
      }
      if (result.success && !("pending" in result && result.pending)) {
        if (ordinaryCreate) setUncertainCreate(false)
        if (ordinaryEdit) setUncertainEdits(previous => ({ ...previous, [transaction!.id]: false }))
        if (session.current.open && session.current.version === submittedSession) {
          form.reset()
          onOpenChange(false)
        }
      } else if (result.success && "pending" in result && result.pending) {
        if (ordinaryEdit) setUncertainEdits(previous => ({ ...previous, [transaction!.id]: false }))
        toast({ title: "Solicitud enviada", description: "Tu pedido de edición fue enviado al administrador para aprobación" })
        if (session.current.open && session.current.version === submittedSession) {
          form.reset()
          onOpenChange(false)
        }
      } else {
        if (ordinaryCreate) setUncertainCreate(true)
        if (ordinaryEdit) setUncertainEdits(previous => ({ ...previous, [transaction!.id]: true }))
        toast({ title: "Error al guardar", description: ordinaryEdit ? [result.error, "No se pudo confirmar el resultado de la edición o solicitud."].filter(Boolean).join(" ") : result.error, variant: "destructive" })
      }
    } catch {
      if (ordinaryDispatched) {
        if (ordinaryCreate) setUncertainCreate(true)
        if (ordinaryEdit) setUncertainEdits(previous => ({ ...previous, [transaction!.id]: true }))
        setAcknowledged(false)
      }
      toast({ title: "Error al guardar", description: "No se pudo confirmar el resultado.", variant: "destructive" })
    } finally {
      if (ordinaryDispatched) updateAttempt(attemptKey, { pending: false })
      submittingRef.current = false
      setIsLoading(false)
    }
  }

  const timezone = useTimezone()
  const today = getDateOnlyInTZ(new Date(), timezone)

  const transactionDateDefault = (() => {
    if (!transaction) return today
    return normalizeDateOnly(transaction.transaction_date)
  })()

  const transactionTimeDefault = (() => {
    if (transaction?.transaction_occurred_at) {
      if (!Number.isNaN(new Date(transaction.transaction_occurred_at).getTime())) {
        return getTimeHHmmInTZ(new Date(transaction.transaction_occurred_at), timezone)
      }
    }

    if (transaction?.transaction_date) {
      const dateObj = parseDateOnlyToLocalDate(transaction.transaction_date)
      if (dateObj) {
        return getTimeHHmmInTZ(dateObj, timezone)
      }
    }

    return getTimeHHmmInTZ(new Date(), timezone)
  })()

  return (
    <>
        <LoadingOverlay active={isLoading} label={isConfirmProjection ? "Confirmando…" : isEditing ? "Guardando…" : "Creando…"} />
        <DialogHeader>
          <DialogTitle className="font-display">
            {isConfirmProjection ? "Confirmar Proyección" : isEditing ? "Editar Transacción" : "Nueva Transacción"}
          </DialogTitle>
          <DialogDescription>
            {isConfirmProjection
              ? "Revisá los montos y ajustalos si es necesario antes de confirmar."
              : isEditing
                ? "Modificá los datos de la transacción"
                : "Ingresá los datos de la nueva transacción"}
          </DialogDescription>
        </DialogHeader>

        {isConfirmProjection && (
          <div className="flex items-start gap-2.5 border border-border bg-muted px-3.5 py-3">
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
            <p className="text-xs text-foreground">
              Estás convirtiendo una proyección en una transacción real. Esta operación afectará el balance y no se puede deshacer. Si necesitás corregirla, deberás eliminar la transacción y volver a crearla como proyección.
            </p>
          </div>
        )}

        <form onSubmit={handleSubmit} className="min-w-0 space-y-4">
          {!customAction && storageFailed && <div role="alert">No se puede guardar sin almacenamiento de sesión disponible. Habilitalo y recargá la página.</div>}
          {!customAction && !isEditing && uncertainCreate && (
            <div role="alert" className="border border-destructive p-3 text-sm space-y-2">
              <p>La transacción podría haberse creado. Revisá la lista de transacciones antes de intentar de nuevo: repetir el envío podría duplicarla.</p>
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
                Entiendo el riesgo de duplicación y quiero volver a enviar.
              </label>
            </div>
          )}
          {!customAction && isEditing && uncertainEdit && (
            <div role="alert" className="border border-destructive p-3 text-sm space-y-2">
              <p>La edición o solicitud de aprobación podría haberse guardado o seguir procesándose. Revisá la transacción y las solicitudes antes de volver a enviar; repetir podría duplicar la solicitud o sobrescribir cambios.</p>
              <label className="flex items-start gap-2">
                <input type="checkbox" checked={acknowledged} onChange={(event) => setAcknowledged(event.target.checked)} />
                Entiendo el riesgo y quiero volver a enviar.
              </label>
            </div>
          )}
          {/* Transaction Type + Category */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="transaction_type" className="block mb-1">Tipo</Label>
              <Select
                name="transaction_type"
                value={selectedType}
                onValueChange={(v) => {
                  setSelectedType(v as TransactionType)
                  setSelectedCategoryId("")
                  setIsBalanceDeducting(false)
                }}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="expense">Gasto</SelectItem>
                  <SelectItem value="income">Ingreso</SelectItem>
                  <SelectItem value="transfer">Transferencia</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label htmlFor="category_id" className="block mb-1">Categoría</Label>
              <Select
                name="category_id"
                value={selectedCategoryId || undefined}
                onValueChange={(value) => {
                  setSelectedCategoryId(value)
                  const selectedCat = categories.find((category) => category.id === value)
                  if (!selectedCat) return
                  if (selectedType === "transfer") {
                    setIsBalanceDeducting(!!selectedCat.balance_deducting_default)
                    if (!isEditing && selectedCat.default_transfer_direction) {
                      setTransferDirection(selectedCat.default_transfer_direction)
                    }
                  }
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Seleccionar categoría" />
                </SelectTrigger>
                <SelectContent>
                  {filteredCategories.map((category) => (
                    <SelectItem key={category.id} value={category.id}>
                      {category.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Account selector */}
          {accounts.length > 0 && (
            <div className={`grid gap-4 ${isInternalTransfer ? "sm:grid-cols-2" : "grid-cols-1"}`}>
              <div className="space-y-2">
                <Label htmlFor="account_id" className="block mb-1">
                  {isInternalTransfer ? "Cuenta origen" : linkedAccountType ? "Tarjeta / Cuenta" : "Cuenta"}
                </Label>
                <Select
                  name="account_id"
                  value={selectedAccountId}
                  onValueChange={setSelectedAccountId}
                >
                  <SelectTrigger id="account_id" aria-describedby={originAccount ? "account_id_balance_hint" : undefined}>
                    <SelectValue placeholder="Seleccionar cuenta" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableAccounts.map((account) => (
                      <SelectItem key={account.id} value={account.id}>
                        {account.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {originAccount && (
                  <AccountBalanceHint
                    id="account_id_balance_hint"
                    account={originAccount}
                    balances={accountBalances}
                    investmentCash={investmentCash}
                  />
                )}
              </div>
              {isInternalTransfer && (
                <div className="space-y-2">
                  <Label htmlFor="destination_account_id" className="block mb-1">Cuenta destino</Label>
                  <Select
                    name="destination_account_id"
                    value={selectedDestinationAccountId}
                    onValueChange={setSelectedDestinationAccountId}
                  >
                    <SelectTrigger id="destination_account_id" aria-describedby={destinationAccount ? "destination_account_id_balance_hint" : undefined}>
                      <SelectValue placeholder="Seleccionar destino" />
                    </SelectTrigger>
                    <SelectContent>
                      {availableDestinationAccounts.map((account) => (
                        <SelectItem key={account.id} value={account.id}>
                          {account.name}{!account.is_active ? " · inactiva" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {destinationAccount && (
                    <AccountBalanceHint
                      id="destination_account_id_balance_hint"
                      account={destinationAccount}
                      balances={accountBalances}
                      investmentCash={investmentCash}
                    />
                  )}
                </div>
              )}
            </div>
          )}

          {selectedType === "transfer" && !isInternalTransfer ? (
            <div className={`grid gap-4 ${isBalanceDeducting ? "sm:grid-cols-2" : "grid-cols-1"}`}>
              <div className="space-y-2">
                <Label htmlFor="is_balance_deducting" className="block mb-1">Impacto en balance</Label>
                <Select
                  name="is_balance_deducting"
                  value={isBalanceDeducting ? "true" : "false"}
                  onValueChange={(value) => setIsBalanceDeducting(value === "true")}
                >
                  <SelectTrigger id="is_balance_deducting">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="false">No impacta balance</SelectItem>
                    <SelectItem value="true">Impacta balance</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {isBalanceDeducting && (
                <div className="space-y-2">
                  <Label htmlFor="transfer_direction" className="block mb-1">Dirección de la transferencia</Label>
                  <Select
                    name="transfer_direction"
                    value={transferDirection || "salida"}
                    onValueChange={(value) => setTransferDirection(value as "entrada" | "salida")}
                  >
                    <SelectTrigger id="transfer_direction">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="entrada">Entrada (dinero entrante)</SelectItem>
                      <SelectItem value="salida">Salida (dinero saliente)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          ) : !isInternalTransfer ? (
            <input type="hidden" name="is_balance_deducting" value="false" />
          ) : (
            // Own-account transfers have implicit balance impact.
            <input type="hidden" name="is_balance_deducting" value="false" />
          )}

          {/* Description */}
          <div className="space-y-2">
            <Label htmlFor="description" className="block mb-1">Descripción</Label>
            <Input
              id="description"
              name="description"
              defaultValue={transaction?.description || ""}
              placeholder="Ej: Pago de luz"
              required
              className="max-w-full"
            />
          </div>

          {/* Date and Time */}
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="transaction_date" className="block mb-1">Fecha</Label>
              <Input
                id="transaction_date"
                name="transaction_date"
                type="date"
                defaultValue={transactionDateDefault}
                required
                className="max-w-full"
              />
              {transaction && !transactionDateDefault && <p className="text-xs text-muted-foreground">Este movimiento no tiene fecha. Ingresala manualmente para guardar.</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="transaction_time" className="block mb-1">Hora</Label>
              <Input
                id="transaction_time"
                name="transaction_time"
                type="time"
                defaultValue={transactionTimeDefault}
                required
                className="max-w-full"
              />
            </div>
          </div>

          {/* Amounts */}
          {isInternalTransfer && originCurrency && destinationCurrency && isCrossCurrency ? (
            isCrossCurrencyArsToUsd ? (
              // Transferencia ARS→USD: dos cotizaciones y montos destino independientes
              <div className="space-y-2">
                <div className="space-y-1.5">
                  <Label className="block mb-1">Monto origen ({originCurrency})</Label>
                  <AmountInput
                    name="amount_ars"
                    value={originAmount}
                    onChange={(e) => {
                      setOriginAmount(e.target.value)
                      setPrimaryAmounts({})
                      setPrimaryManualRates(new Set())
                      setSecondaryAmounts({})
                      setSecondaryManualRates(new Set())
                    }}
                    placeholder="0.00"
                    className="max-w-full"
                  />
                </div>

                {/* USD Oficial — guarda en amount_usd_oficial */}
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">USD Oficial</Label>
                  <div className="flex gap-2 items-center">
                    <Select
                      value={primaryRateType}
                      onValueChange={setPrimaryRateType}
                      disabled={!exchangeRates?.length}
                    >
                      <SelectTrigger className="w-[108px] shrink-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(exchangeRates ?? [])
                          .filter((r) => r.rate_type !== "usd_crypto")
                          .map((r) => (
                            <SelectItem key={r.rate_type} value={r.rate_type}>
                              {RATE_LABELS[r.rate_type] ?? r.rate_type}
                            </SelectItem>
                          ))}
                        {!exchangeRates?.length && <SelectItem value="usd_oficial" disabled>Sin datos</SelectItem>}
                      </SelectContent>
                    </Select>
                    <AmountInput
                      name="amount_usd_oficial"
                      value={primaryAmount}
                      onChange={(e) => {
                        const v = e.target.value
                        setPrimaryAmounts((prev) => ({ ...prev, [primaryRateType]: v }))
                        setPrimaryManualRates((prev) => new Set([...prev, primaryRateType]))
                      }}
                      placeholder="0.00"
                      className="flex-1"
                    />
                  </div>
                  {primaryRate && (
                    <p className="text-[11px] text-muted-foreground">
                      {isPrimaryManual && (parseFloat(originAmount) || 0) > 0 && (parseFloat(primaryAmount) || 0) > 0
                        ? `Tasa efectiva: $${((parseFloat(originAmount) || 0) / (parseFloat(primaryAmount) || 1)).toLocaleString("es-AR")} / USD`
                        : `Tasa venta ${RATE_LABELS[primaryRateType] ?? primaryRateType}: $${primaryRate.sell_rate.toLocaleString("es-AR")} / USD`}
                    </p>
                  )}
                </div>

                {/* USD Crypto — guarda en amount_usd_crypto */}
                <div className="space-y-1">
                  <Label className="text-[11px] text-muted-foreground">USD Crypto</Label>
                  <div className="flex gap-2 items-center">
                    <Select
                      value={secondaryRateType}
                      onValueChange={setSecondaryRateType}
                      disabled={!exchangeRates?.length}
                    >
                      <SelectTrigger className="w-[108px] shrink-0">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(exchangeRates ?? []).map((r) => (
                          <SelectItem key={r.rate_type} value={r.rate_type}>
                            {RATE_LABELS[r.rate_type] ?? r.rate_type}
                          </SelectItem>
                        ))}
                        {!exchangeRates?.length && <SelectItem value="usd_crypto" disabled>Sin datos</SelectItem>}
                      </SelectContent>
                    </Select>
                    <AmountInput
                      name="amount_usd_crypto"
                      value={secondaryAmount}
                      onChange={(e) => {
                        const v = e.target.value
                        setSecondaryAmounts((prev) => ({ ...prev, [secondaryRateType]: v }))
                        setSecondaryManualRates((prev) => new Set([...prev, secondaryRateType]))
                      }}
                      placeholder="0.00"
                      className="flex-1"
                    />
                  </div>
                  {secondaryRate && (
                    <p className="text-[11px] text-muted-foreground">
                      {isSecondaryManual && (parseFloat(originAmount) || 0) > 0 && (parseFloat(secondaryAmount) || 0) > 0
                        ? `Tasa efectiva: $${((parseFloat(originAmount) || 0) / (parseFloat(secondaryAmount) || 1)).toLocaleString("es-AR")} / USD`
                        : `Tasa venta ${RATE_LABELS[secondaryRateType] ?? secondaryRateType}: $${secondaryRate.sell_rate.toLocaleString("es-AR")} / USD`}
                    </p>
                  )}
                </div>
              </div>
            ) : (
              // USD→ARS uses one rate and an ARS destination.
              <div className="space-y-1.5">
                <div className="grid gap-3 grid-cols-[1fr_auto_1fr]">
                  <div className="space-y-2">
                    <Label className="block mb-1">Monto origen ({originCurrency})</Label>
                    <AmountInput
                      name="amount_usd_oficial"
                      value={originAmount}
                      onChange={(e) => {
                        setOriginAmount(e.target.value)
                        setPrimaryAmounts({})
                        setPrimaryManualRates(new Set())
                      }}
                      placeholder="0.00"
                      className="max-w-full"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="block mb-1">Cotización</Label>
                    <Select
                      value={primaryRateType}
                      onValueChange={setPrimaryRateType}
                      disabled={!exchangeRates?.length}
                    >
                      <SelectTrigger className="w-[108px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(exchangeRates ?? []).map((r) => (
                          <SelectItem key={r.rate_type} value={r.rate_type}>
                            {RATE_LABELS[r.rate_type] ?? r.rate_type}
                          </SelectItem>
                        ))}
                        {!exchangeRates?.length && (
                          <SelectItem value="usd_oficial" disabled>Sin datos</SelectItem>
                        )}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label className="block mb-1">Monto destino ({destinationCurrency})</Label>
                    <AmountInput
                      name="amount_ars"
                      value={primaryAmount}
                      onChange={(e) => {
                        const v = e.target.value
                        setPrimaryAmounts((prev) => ({ ...prev, [primaryRateType]: v }))
                        setPrimaryManualRates((prev) => new Set([...prev, primaryRateType]))
                      }}
                      placeholder="0.00"
                      className="max-w-full"
                    />
                  </div>
                </div>
                {primaryRate && (
                  <p className="text-xs text-muted-foreground">
                    {isPrimaryManual && (parseFloat(originAmount) || 0) > 0 && (parseFloat(primaryAmount) || 0) > 0
                      ? `Tasa efectiva: $${((parseFloat(primaryAmount) || 0) / (parseFloat(originAmount) || 1)).toLocaleString("es-AR")} / USD`
                      : `Tasa compra ${RATE_LABELS[primaryRateType] ?? primaryRateType}: $${primaryRate.buy_rate.toLocaleString("es-AR")} / USD`}
                  </p>
                )}
                <input type="hidden" name="amount_usd_crypto" value="0" />
              </div>
            )
          ) : (
            <MultiCurrencyAmounts
              key={`${transaction?.id ?? "new"}-${selectedAccountId}-${selectedType}`}
              exchangeRates={exchangeRates}
              initialValues={{
                ars: Math.abs(Number(transaction?.amount_ars ?? 0)),
                usdOficial: Math.abs(Number(transaction?.amount_usd_oficial ?? 0)),
                usdCrypto: Math.abs(Number(transaction?.amount_usd_crypto ?? 0)),
              }}
              names={{
                ars: "amount_ars",
                usdOficial: "amount_usd_oficial",
                usdCrypto: "amount_usd_crypto",
              }}
            />
          )}

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="notes" className="block mb-1">Notas (opcional)</Label>
            <Textarea
              id="notes"
              name="notes"
              defaultValue={transaction?.notes || ""}
              placeholder="Observaciones adicionales..."
              rows={2}
              className="max-w-full"
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button pending={isLoading}
              type="submit"
              disabled={isLoading || (!customAction && (!storageReady || storageFailed || ((isEditing ? uncertainEdit : uncertainCreate) && !acknowledged)))}
            >
              {isLoading
                ? isConfirmProjection ? "Confirmando..." : "Guardando..."
                : isConfirmProjection ? "Impactar transacción" : isEditing ? "Guardar cambios" : "Crear"}
            </Button>
          </DialogFooter>
        </form>
    </>
  )
}

// Convenience trigger for creating a transaction
interface TransactionFormButtonProps {
  categories: Category[]
  accounts?: Account[]
  exchangeRates?: ExchangeRate[]
}

export function TransactionFormButton({ categories, accounts = [], exchangeRates }: TransactionFormButtonProps) {
  const [open, setOpen] = useState(false)

  return (
    <>
      <Button onClick={() => setOpen(true)}>
        <Plus className="mr-2 h-4 w-4" />
        Nueva Transacción
      </Button>
      <TransactionForm open={open} onOpenChange={setOpen} categories={categories} accounts={accounts} exchangeRates={exchangeRates} />
    </>
  )
}
