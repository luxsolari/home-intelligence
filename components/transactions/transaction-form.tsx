"use client"

import { useMemo, useState } from "react"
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
import type { Category, Transaction, TransactionType } from "@/lib/types"

interface TransactionFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  categories: Category[]
  transaction?: Transaction & { category: { id: string; name: string } | null }
}

export function TransactionForm({ open, onOpenChange, categories, transaction }: TransactionFormProps) {
  const [isLoading, setIsLoading] = useState(false)
  const [selectedType, setSelectedType] = useState<TransactionType>(transaction?.transaction_type || "expense")
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>(transaction?.category_id || "")
  const [transferDirection, setTransferDirection] = useState<"entrada" | "salida" | null>(transaction?.transfer_direction || null)
  const [isRecurring, setIsRecurring] = useState(transaction?.is_recurring || false)
  const [paymentMethod, setPaymentMethod] = useState(transaction?.payment_method || "")
  const [isTaxDeductible, setIsTaxDeductible] = useState(transaction?.is_tax_deductible || false)
  const [debtName, setDebtName] = useState(transaction?.debt_name || "")
  const [isGrossAmount, setIsGrossAmount] = useState(transaction?.is_gross_amount || false)

  const isEditing = !!transaction

  const filteredCategories = categories.filter((c) => c.type === selectedType)

  const selectedTransferCategory = useMemo(
    () => categories.find((category) => category.id === selectedCategoryId && category.type === "transfer"),
    [categories, selectedCategoryId],
  )

  const initialTransferDeducting =
    transaction?.transaction_type === "transfer"
      ? !!transaction.is_balance_deducting
      : !!selectedTransferCategory?.balance_deducting_default

  const [isBalanceDeducting, setIsBalanceDeducting] = useState(initialTransferDeducting)

  async function handleSubmit(formData: FormData) {
    setIsLoading(true)
    try {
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

      const result = isEditing ? await updateTransaction(transaction.id, formData) : await createTransaction(formData)

      if (result.success) {
        onOpenChange(false)
      } else {
        console.error("Error:", result.error)
      }
    } finally {
      setIsLoading(false)
    }
  }

  const today = (() => {
    const now = new Date()
    const year = now.getFullYear()
    const month = String(now.getMonth() + 1).padStart(2, "0")
    const day = String(now.getDate()).padStart(2, "0")
    return `${year}-${month}-${day}`
  })()

  const transactionDateDefault = (() => {
    if (!transaction?.transaction_date) return today
    
    // Handle timestamps with time information
    const dateStr = transaction.transaction_date
    if (dateStr.includes("T")) {
      // It's a timestamp, extract just the date part
      const date = new Date(dateStr)
      if (!Number.isNaN(date.getTime())) {
        const year = date.getFullYear()
        const month = String(date.getMonth() + 1).padStart(2, "0")
        const day = String(date.getDate()).padStart(2, "0")
        return `${year}-${month}-${day}`
      }
    }
    
    // Handle date-only strings (YYYY-MM-DD)
    if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
      return dateStr
    }

    const parsed = new Date(dateStr)
    if (!Number.isNaN(parsed.getTime())) {
      const year = parsed.getFullYear()
      const month = String(parsed.getMonth() + 1).padStart(2, "0")
      const day = String(parsed.getDate()).padStart(2, "0")
      return `${year}-${month}-${day}`
    }

    return today
  })()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-serif">{isEditing ? "Editar Transacción" : "Nueva Transacción"}</DialogTitle>
          <DialogDescription>
            {isEditing ? "Modificá los datos de la transacción" : "Ingresá los datos de la nueva transacción"}
          </DialogDescription>
        </DialogHeader>

        <form action={handleSubmit} className="space-y-4">
          {/* Transaction Type */}
          <div className="space-y-2">
            <Label htmlFor="transaction_type">Tipo</Label>
            <Select
              name="transaction_type"
              value={selectedType}
              onValueChange={(v) => {
                const nextType = v as TransactionType
                setSelectedType(nextType)
                if (nextType !== "transfer") {
                  setIsBalanceDeducting(false)
                } else {
                  const defaultDeducting = categories.find(
                    (category) => category.id === selectedCategoryId && category.type === "transfer",
                  )?.balance_deducting_default
                  setIsBalanceDeducting(!!defaultDeducting)
                }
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

          {/* Category */}
          <div className="space-y-2">
            <Label htmlFor="category_id">Categoría</Label>
            <Select
              name="category_id"
              value={selectedCategoryId || undefined}
              onValueChange={(value) => {
                setSelectedCategoryId(value)
                if (selectedType === "transfer") {
                  const defaultDeducting = categories.find(
                    (category) => category.id === value && category.type === "transfer",
                  )?.balance_deducting_default
                  setIsBalanceDeducting(!!defaultDeducting)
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

          {selectedType === "transfer" ? (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="is_balance_deducting">Impacto en balance</Label>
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
                  <Label htmlFor="transfer_direction">Dirección de la transferencia</Label>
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
          ) : (
            <input type="hidden" name="is_balance_deducting" value="false" />
          )}

          {/* Description */}
          <div className="space-y-2">
            <Label htmlFor="description">Descripción</Label>
            <Input
              id="description"
              name="description"
              defaultValue={transaction?.description || ""}
              placeholder="Ej: Pago de luz"
              required
            />
          </div>

          {/* Date */}
          <div className="space-y-2">
            <Label htmlFor="transaction_date">Fecha</Label>
            <Input
              id="transaction_date"
              name="transaction_date"
              type="date"
              defaultValue={transactionDateDefault}
              required
            />
          </div>

          {/* Amounts */}
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2">
              <Label htmlFor="amount_ars">Monto ARS</Label>
              <Input
                id="amount_ars"
                name="amount_ars"
                type="number"
                step="0.01"
                defaultValue={transaction?.amount_ars || ""}
                placeholder="0.00"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="amount_usd_oficial">USD Oficial</Label>
              <Input
                id="amount_usd_oficial"
                name="amount_usd_oficial"
                type="number"
                step="0.01"
                defaultValue={transaction?.amount_usd_oficial || ""}
                placeholder="0.00"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="amount_usd_crypto">USD Crypto</Label>
              <Input
                id="amount_usd_crypto"
                name="amount_usd_crypto"
                type="number"
                step="0.01"
                defaultValue={transaction?.amount_usd_crypto || ""}
                placeholder="0.00"
              />
            </div>
          </div>

          {/* Transaction Details */}
          <div className="border-t pt-4 space-y-4">
            <p className="text-sm font-medium text-muted-foreground">Detalles Adicionales</p>

            {/* Recurring - All types */}
            <div className="flex items-center gap-3">
              <input
                id="is_recurring"
                name="is_recurring"
                type="checkbox"
                checked={isRecurring}
                onChange={(e) => setIsRecurring(e.target.checked)}
                className="h-4 w-4"
              />
              <Label htmlFor="is_recurring" className="font-normal cursor-pointer">
                Recurrente
              </Label>
            </div>

            {/* Payment Method - Expense/Income/Transfer */}
            {selectedType !== "transfer" && (
              <div className="space-y-2">
                <Label htmlFor="payment_method">Medio de Pago (opcional)</Label>
                <Input
                  id="payment_method"
                  name="payment_method"
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  placeholder="Ej: VISA, Transferencia, Efectivo"
                />
              </div>
            )}

            {/* Tax Deductible - Expense */}
            {selectedType === "expense" && (
              <>
                <div className="flex items-center gap-3">
                  <input
                    id="is_tax_deductible"
                    name="is_tax_deductible"
                    type="checkbox"
                    checked={isTaxDeductible}
                    onChange={(e) => setIsTaxDeductible(e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="is_tax_deductible" className="font-normal cursor-pointer">
                    Deducible de impuestos
                  </Label>
                </div>

                <div className="space-y-2">
                  <Label htmlFor="debt_name">Deuda/Préstamo (opcional)</Label>
                  <Input
                    id="debt_name"
                    name="debt_name"
                    value={debtName}
                    onChange={(e) => setDebtName(e.target.value)}
                    placeholder="Ej: Préstamo Personal, Tarjeta AMEX"
                  />
                </div>
              </>
            )}

            {/* Tax Deductible & Gross/Net - Income */}
            {selectedType === "income" && (
              <>
                <div className="flex items-center gap-3">
                  <input
                    id="is_tax_deductible_income"
                    name="is_tax_deductible"
                    type="checkbox"
                    checked={isTaxDeductible}
                    onChange={(e) => setIsTaxDeductible(e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="is_tax_deductible_income" className="font-normal cursor-pointer">
                    Sujeto a impuesto
                  </Label>
                </div>

                <div className="flex items-center gap-3">
                  <input
                    id="is_gross_amount"
                    name="is_gross_amount"
                    type="checkbox"
                    checked={isGrossAmount}
                    onChange={(e) => setIsGrossAmount(e.target.checked)}
                    className="h-4 w-4"
                  />
                  <Label htmlFor="is_gross_amount" className="font-normal cursor-pointer">
                    Monto bruto (antes de impuestos)
                  </Label>
                </div>
              </>
            )}
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="notes">Notas (opcional)</Label>
            <Textarea
              id="notes"
              name="notes"
              defaultValue={transaction?.notes || ""}
              placeholder="Observaciones adicionales..."
              rows={2}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={isLoading}>
              {isLoading ? "Guardando..." : isEditing ? "Guardar cambios" : "Crear"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
