"use client"

import { useEffect, useMemo, useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { createTransaction, updateTransaction } from "@/lib/actions/transactions"
import { useToast } from "@/hooks/use-toast"
import { LoadingOverlay } from "@/components/ui/loading-overlay"
import { normalizeDateOnly, getDateOnlyInTZ, getTimeHHmmInTZ, parseDateOnlyToLocalDate } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { AmountInput } from "@/components/ui/amount-input"
import { CalendarClock } from "lucide-react"
import type { Account, Category, ExchangeRate, Transaction, TransactionType } from "@/lib/types"
import { MultiCurrencyAmounts } from "@/components/financial/multi-currency-amounts"
import { matchesTransferCounterparty } from "@/lib/account-rules"

const RATE_LABELS: Record<string, string> = {
  usd_oficial: "Oficial",
  usd_crypto: "Crypto",
  usd_tarjeta: "Tarjeta",
  usd_mep: "MEP",
}

interface TransactionFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: Category[]
  accounts?: Account[]
  transaction?: Transaction & { category: { id: string; name: string } | null }
  customAction?: (id: string | null, formData: FormData) => Promise<{ success: boolean; error?: string }>
  mode?: "confirm-projection"
  exchangeRates?: ExchangeRate[]
}

export function TransactionForm({ open, onOpenChange, categories, accounts = [], transaction, customAction, mode, exchangeRates }: TransactionFormProps) {
  const isConfirmProjection = mode === "confirm-projection"
  const { toast } = useToast()
  const [isLoading, setIsLoading] = useState(false)
  const [selectedType, setSelectedType] = useState<TransactionType>(transaction?.transaction_type || "expense")
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(transaction?.category_id || "")
  const [transferDirection, setTransferDirection] = useState<"entrada" | "salida" | null>(transaction?.transfer_direction || null)
  const [isRecurring, setIsRecurring] = useState(transaction?.is_recurring || false)
  const [paymentMethod, setPaymentMethod] = useState(transaction?.payment_method || "")
  const [isTaxDeductible, setIsTaxDeductible] = useState(transaction?.is_tax_deductible || false)
  const [debtName, setDebtName] = useState(transaction?.debt_name || "")
  const [isGrossAmount, setIsGrossAmount] = useState(transaction?.is_gross_amount || false)
  const [selectedAccountId, setSelectedAccountId] = useState<string>(transaction?.account_id || "")
  const [selectedDestinationAccountId, setSelectedDestinationAccountId] = useState<string>(transaction?.destination_account_id || "")

  const isEditing = !!transaction

  const filteredCategories = categories.filter((c) => c.type === selectedType)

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
        if (a.type === "investment") return isActiveOrExisting && selectedType === "transfer"
        return isActiveOrExisting
      })

  const availableDestinationAccounts = accounts.filter((a) => {
    const isActiveOrExisting = a.is_active || a.id === transaction?.destination_account_id
    if (!isActiveOrExisting || a.id === selectedAccountId) return false
    if (linkedDestinationAccountType) return a.type === linkedDestinationAccountType
    if (!matchesTransferCounterparty(a.type, linkedAccountType)) return false
    return true
  })

  const isInternalTransfer = !!selectedTransferCategory?.is_internal_transfer

  const originAccount = useMemo(
    () => accounts.find((a) => a.id === selectedAccountId),
    [accounts, selectedAccountId],
  )
  const destinationAccount = useMemo(
    () => accounts.find((a) => a.id === selectedDestinationAccountId),
    [accounts, selectedDestinationAccountId],
  )
  const originCurrency = isInternalTransfer ? (originAccount?.currency ?? null) : null
  const destinationCurrency = isInternalTransfer ? (destinationAccount?.currency ?? null) : null
  const isCrossCurrency = isInternalTransfer && !!originCurrency && !!destinationCurrency && originCurrency !== destinationCurrency

  const [selectedRateType, setSelectedRateType] = useState<string>("usd_oficial")
  const [originAmount, setOriginAmount] = useState<string>("")
  // Mapa de montos destino por tipo de cotización, para persistir entre cambios de tasa
  const [destinationAmounts, setDestinationAmounts] = useState<Record<string, string>>({})
  // Conjunto de tasas cuyos montos fueron sobreescritos manualmente por el usuario
  const [manualRates, setManualRates] = useState<Set<string>>(new Set())

  const selectedRate = (exchangeRates ?? []).find((r) => r.rate_type === selectedRateType) ?? null

  // Monto destino y flag de override para la tasa actualmente seleccionada
  const destinationAmount = destinationAmounts[selectedRateType] ?? ""
  const isCurrentRateManual = manualRates.has(selectedRateType)

  // Poblar montos al editar una transferencia cruzada existente
  useEffect(() => {
    if (!isEditing || !transaction || !isCrossCurrency) return
    const originAmt = originCurrency === "ARS"
      ? Math.abs(Number(transaction.amount_ars))
      : Math.abs(Number(transaction.amount_usd_oficial))
    setOriginAmount(String(originAmt || ""))

    // Buscar el monto destino en ambos campos por si fue guardado en amount_usd_crypto
    const destAmt = destinationCurrency === "USD"
      ? (Math.abs(Number(transaction.amount_usd_oficial)) || Math.abs(Number(transaction.amount_usd_crypto)) || 0)
      : Math.abs(Number(transaction.amount_ars))
    if (destAmt > 0) {
      setDestinationAmounts({ usd_oficial: String(destAmt) })
      setManualRates(new Set(["usd_oficial"]))
    } else {
      setDestinationAmounts({})
      setManualRates(new Set())
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isEditing, isCrossCurrency])

  // Auto-fill: calcula el monto destino para la tasa activa cuando no hay un valor guardado
  useEffect(() => {
    if (!isCrossCurrency || !selectedRate || destinationAmounts[selectedRateType] !== undefined) return
    const origin = parseFloat(originAmount) || 0
    if (origin === 0) return
    const computed = originCurrency === "ARS"
      ? origin / selectedRate.sell_rate
      : origin * selectedRate.buy_rate
    setDestinationAmounts((prev) => ({ ...prev, [selectedRateType]: computed.toFixed(2) }))
  }, [originAmount, selectedRateType, destinationAmounts, isCrossCurrency, selectedRate, originCurrency])

  useEffect(() => {
    if (selectedAccountId && !availableAccounts.some((account) => account.id === selectedAccountId)) {
      setSelectedAccountId("")
    }
  }, [availableAccounts, selectedAccountId])

  useEffect(() => {
    if (!isInternalTransfer) {
      setSelectedDestinationAccountId("")
    } else if (
      selectedDestinationAccountId === selectedAccountId ||
      (selectedDestinationAccountId && !availableDestinationAccounts.some((a) => a.id === selectedDestinationAccountId))
    ) {
      setSelectedDestinationAccountId("")
    }
  }, [isInternalTransfer, selectedAccountId, selectedDestinationAccountId, availableDestinationAccounts])

  const initialTransferDeducting =
    transaction?.transaction_type === "transfer"
      ? !!transaction.is_balance_deducting
      : !!selectedTransferCategory?.balance_deducting_default

  const [isBalanceDeducting, setIsBalanceDeducting] = useState(initialTransferDeducting)

  async function handleSubmit(formData: FormData) {
    setIsLoading(true)
    try {
      if (isInternalTransfer && originCurrency && destinationCurrency) {
        if (isCrossCurrency) {
          if ((parseFloat(originAmount) || 0) === 0) {
            toast({ title: "Falta el monto origen", description: `Ingresá el monto ${originCurrency} que salió de la cuenta origen.`, variant: "destructive" })
            return
          }
          if ((parseFloat(destinationAmount) || 0) === 0) {
            toast({ title: "Falta el monto destino", description: `Ingresá el monto ${destinationCurrency} que llegó a la cuenta destino.`, variant: "destructive" })
            return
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
      formData.append("is_recurring", isRecurring ? "true" : "false")
      if (paymentMethod) {
        formData.append("payment_method", paymentMethod)
      }
      formData.append("is_tax_deductible", isTaxDeductible ? "true" : "false")
      if (debtName) {
        formData.append("debt_name", debtName)
      }
      formData.append("is_gross_amount", isGrossAmount ? "true" : "false")
      if (isBalanceDeducting !== undefined) {
        formData.append("is_balance_deducting", isBalanceDeducting ? "true" : "false")
      }
      if (selectedAccountId) {
        formData.append("account_id", selectedAccountId)
      }
      if (isInternalTransfer && selectedDestinationAccountId) {
        formData.append("destination_account_id", selectedDestinationAccountId)
      }

      let result: { success: boolean; error?: string; pending?: boolean }
      if (customAction) {
        result = await customAction(transaction?.id ?? null, formData)
      } else if (isEditing && transaction?.id) {
        result = await updateTransaction(transaction.id, formData)
      } else {
        result = await createTransaction(formData)
      }

      if (result.success && !("pending" in result && result.pending)) {
        onOpenChange(false)
      } else if ("pending" in result && result.pending) {
        toast({ title: "Solicitud enviada", description: "Tu pedido de edición fue enviado al administrador para aprobación" })
        onOpenChange(false)
      } else {
        toast({ title: "Error al guardar", description: result.error, variant: "destructive" })
      }
    } finally {
      setIsLoading(false)
    }
  }

  const timezone = useTimezone()
  const today = getDateOnlyInTZ(new Date(), timezone)

  const transactionDateDefault = (() => {
    if (!transaction?.transaction_date) return today
    return normalizeDateOnly(transaction.transaction_date) || today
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
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <LoadingOverlay active={isLoading} label={isConfirmProjection ? "Confirmando…" : isEditing ? "Guardando…" : "Creando…"} />
        <DialogHeader>
          <DialogTitle className="font-serif">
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
          <div className="flex items-start gap-2.5 rounded-lg border border-violet-500/30 bg-violet-500/10 px-3.5 py-3">
            <CalendarClock className="mt-0.5 h-4 w-4 shrink-0 text-violet-500" />
            <p className="text-xs text-violet-600 dark:text-violet-400">
              Estás convirtiendo una proyección en una transacción real. Esta operación afectará el balance y no se puede deshacer. Si necesitás corregirla, deberás eliminar la transacción y volver a crearla como proyección.
            </p>
          </div>
        )}

        <form action={handleSubmit} className="space-y-4">
          {/* Transaction Type + Category — 2-col */}
          <div className="grid grid-cols-2 gap-4">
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
                  } else if (!isEditing) {
                    setIsRecurring(!!selectedCat.is_recurring)
                    setPaymentMethod(selectedCat.default_payment_method || "")
                    setIsTaxDeductible(!!selectedCat.is_tax_deductible)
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
                  value={selectedAccountId || undefined}
                  onValueChange={setSelectedAccountId}
                >
                  <SelectTrigger id="account_id">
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
              </div>
              {isInternalTransfer && (
                <div className="space-y-2">
                  <Label htmlFor="destination_account_id" className="block mb-1">Cuenta destino</Label>
                  <Select
                    name="destination_account_id"
                    value={selectedDestinationAccountId || undefined}
                    onValueChange={setSelectedDestinationAccountId}
                  >
                    <SelectTrigger id="destination_account_id">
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
            // Transferencia entre cuentas propias: el impacto de balance es implícito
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
            <div className="space-y-1.5">
                <div className="grid gap-3 grid-cols-[1fr_auto_1fr]">
                  <div className="space-y-2">
                    <Label className="block mb-1">Monto origen ({originCurrency})</Label>
                    <AmountInput
                      name={originCurrency === "ARS" ? "amount_ars" : "amount_usd_oficial"}
                      value={originAmount}
                      onChange={(e) => {
                        setOriginAmount(e.target.value)
                        // Limpiar todos los montos guardados para que se recalculen con el nuevo origen
                        setDestinationAmounts({})
                        setManualRates(new Set())
                      }}
                      placeholder="0.00"
                      className="max-w-full"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label className="block mb-1">Cotización</Label>
                    <Select
                      value={selectedRateType}
                      onValueChange={setSelectedRateType}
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
                      name={destinationCurrency === "ARS" ? "amount_ars" : "amount_usd_oficial"}
                      value={destinationAmount}
                      onChange={(e) => {
                        const v = e.target.value
                        setDestinationAmounts((prev) => ({ ...prev, [selectedRateType]: v }))
                        setManualRates((prev) => new Set([...prev, selectedRateType]))
                      }}
                      placeholder="0.00"
                      className="max-w-full"
                    />
                  </div>
                </div>
                {selectedRate && (
                  <p className="text-xs text-muted-foreground">
                    {isCurrentRateManual && (parseFloat(originAmount) || 0) > 0 && (parseFloat(destinationAmount) || 0) > 0
                      ? `Tasa efectiva: $${(
                          originCurrency === "ARS"
                            ? (parseFloat(originAmount) || 0) / (parseFloat(destinationAmount) || 1)
                            : (parseFloat(destinationAmount) || 0) / (parseFloat(originAmount) || 1)
                        ).toLocaleString("es-AR")} / USD`
                      : originCurrency === "ARS"
                        ? `Tasa venta ${RATE_LABELS[selectedRateType] ?? selectedRateType}: $${selectedRate.sell_rate.toLocaleString("es-AR")} / USD`
                        : `Tasa compra ${RATE_LABELS[selectedRateType] ?? selectedRateType}: $${selectedRate.buy_rate.toLocaleString("es-AR")} / USD`}
                  </p>
                )}
                <input type="hidden" name="amount_usd_crypto" value="0" />
            </div>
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

          {/* Transaction Details */}
          <div className="border-t pt-4 space-y-3">
            <p className="text-sm font-medium text-muted-foreground">Detalles Adicionales</p>

            {/* Checkboxes — flex row, wrap on small screens */}
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <div className="flex items-center gap-2">
                <input
                  id="is_recurring"
                  name="is_recurring"
                  type="checkbox"
                  checked={isRecurring}
                  onChange={(e) => setIsRecurring(e.target.checked)}
                  className="h-4 w-4"
                />
                <Label htmlFor="is_recurring" className="font-normal cursor-pointer">Recurrente</Label>
              </div>

              {selectedType === "expense" && (
                <div className="flex items-center gap-2">
                  <input
                    id="is_tax_deductible"
                    name="is_tax_deductible"
                    type="checkbox"
                    checked={isTaxDeductible}
                    onChange={(e) => setIsTaxDeductible(e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="is_tax_deductible" className="font-normal cursor-pointer">Deducible de impuestos</Label>
                </div>
              )}

              {selectedType === "income" && (
                <>
                  <div className="flex items-center gap-2">
                    <input
                      id="is_tax_deductible_income"
                      name="is_tax_deductible"
                      type="checkbox"
                      checked={isTaxDeductible}
                      onChange={(e) => setIsTaxDeductible(e.target.checked)}
                      className="h-4 w-4"
                    />
                    <Label htmlFor="is_tax_deductible_income" className="font-normal cursor-pointer">Sujeto a impuesto</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      id="is_gross_amount"
                      name="is_gross_amount"
                      type="checkbox"
                      checked={isGrossAmount}
                      onChange={(e) => setIsGrossAmount(e.target.checked)}
                      className="h-4 w-4"
                    />
                    <Label htmlFor="is_gross_amount" className="font-normal cursor-pointer">Monto bruto</Label>
                  </div>
                </>
              )}
            </div>

            {/* Text inputs — 2-col grid for non-transfers */}
            {selectedType !== "transfer" && (
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="payment_method" className="block mb-1">Medio de Pago (opcional)</Label>
                  <Input
                    id="payment_method"
                    name="payment_method"
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                    placeholder="Ej: VISA, Efectivo"
                    className="max-w-full"
                  />
                </div>
                {selectedType === "expense" && (
                  <div className="space-y-2">
                    <Label htmlFor="debt_name" className="block mb-1">Deuda/Préstamo (opcional)</Label>
                    <Input
                      id="debt_name"
                      name="debt_name"
                      value={debtName}
                      onChange={(e) => setDebtName(e.target.value)}
                      placeholder="Ej: Préstamo Personal"
                      className="max-w-full"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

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
            <Button
              type="submit"
              disabled={isLoading}
              className={isConfirmProjection ? "bg-violet-600 text-white hover:bg-violet-700 dark:bg-violet-600 dark:hover:bg-violet-500" : undefined}
            >
              {isLoading
                ? isConfirmProjection ? "Confirmando..." : "Guardando..."
                : isConfirmProjection ? "Impactar transacción" : isEditing ? "Guardar cambios" : "Crear"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
