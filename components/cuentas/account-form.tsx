"use client"

import { useState, useMemo } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { Plus, Loader2 } from "lucide-react"
import { createAccount, updateAccount } from "@/lib/actions/accounts"
import { logClientError } from "@/lib/server-error-utils"
import type { Account } from "@/lib/types"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { useTimezone } from "@/components/providers/timezone-context"
import { getDateOnlyInTZ } from "@/lib/date-utils"
import { MultiCurrencyAmounts } from "@/components/financial/multi-currency-amounts"
import type { CurrencyAmounts } from "@/lib/multi-currency-utils"
import type { ExchangeRate } from "@/lib/types"

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  cash:           "Efectivo",
  bank:           "Cuenta Bancaria",
  digital_wallet: "Billetera Digital",
  credit_card:    "Tarjeta de Crédito",
  savings:        "Cuenta de Ahorro",
  investment:     "Cuenta de Inversión",
  legacy:         "Legado",
}

interface AccountFormProps {
  account?: Account
  trigger?: React.ReactNode
  exchangeRates?: ExchangeRate[]
}

export function AccountForm({ account, trigger, exchangeRates = [] }: AccountFormProps) {
  const router = useRouter()
  const { toast } = useToast()
  const timezone = useTimezone()
  const today = useMemo(() => getDateOnlyInTZ(new Date(), timezone), [timezone])
  const [open, setOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  // Legacy no es editable; investment se administra desde Activos salvo conversión desde ahorro.
  const [selectedType, setSelectedType] = useState<Exclude<Account["type"], "legacy"> | "">(
    account?.type === "legacy" || account?.type === "investment" ? "" : (account?.type ?? ""),
  )
  const [selectedCurrency, setSelectedCurrency] = useState<Account["currency"]>(account?.currency ?? "ARS")
  const [impactsBalance, setImpactsBalance] = useState(account?.impacts_balance ?? true)
  const [isActive, setIsActive] = useState(account?.is_active ?? true)
  const [openingAmounts, setOpeningAmounts] = useState<CurrencyAmounts>({
    ars: account?.currency === "ARS" ? Number(account.initial_balance) : 0,
    usdOficial: account?.currency === "USD" ? Number(account.initial_balance) : 0,
    usdCrypto: account?.currency === "USD" ? Number(account.initial_balance) : 0,
  })

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setIsSubmitting(true)

    const formData = new FormData(e.currentTarget)
    const data = {
      name:                 formData.get("name") as string,
      type:                 selectedType as Exclude<Account["type"], "legacy">,
      currency:             selectedCurrency,
      initial_balance:      selectedCurrency === "ARS"
        ? openingAmounts.ars
        : openingAmounts.usdOficial || openingAmounts.usdCrypto,
      initial_balance_date: formData.get("initial_balance_date") as string,
      impacts_balance:      impactsBalance,
      color:                formData.get("color") as string || "#6B7280",
      icon:                 "wallet",
      is_active:            isActive,
      notes:                (formData.get("notes") as string) || null,
    }

    try {
      const result = account
        ? await updateAccount(account.id, data)
        : await createAccount(data)

      if (result.success) {
        const isPending = "pending" in result && result.pending
        setOpen(false)
        router.refresh()
        toast({
          title: isPending ? "Solicitud enviada" : account ? "Cuenta actualizada" : "Cuenta creada",
          description: isPending
            ? "La edición quedó pendiente de aprobación"
            : account
              ? "La cuenta se actualizó correctamente"
              : "La cuenta se creó correctamente",
        })
      } else {
        toast({ title: "Error", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error submitting account:", error)
      toast({ title: "Error", description: "Ocurrió un error inesperado", variant: "destructive" })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button>
            <Plus className="mr-2 h-4 w-4" />
            Nueva Cuenta
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{account ? "Editar Cuenta" : "Nueva Cuenta"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="name">Nombre</Label>
            <Input
              id="name"
              name="name"
              defaultValue={account?.name}
              placeholder="MercadoPago, Banco Galicia..."
              required
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="type">Tipo</Label>
              <Select
                name="type"
                value={selectedType}
                onValueChange={(v) => {
                  const next = v as Exclude<Account["type"], "legacy">
                  setSelectedType(next)
                  if (next === "investment") setImpactsBalance(false)
                  if (next === "savings") setImpactsBalance(false)
                  if (next === "credit_card") setImpactsBalance(false)
                }}
                required
              >
                <SelectTrigger id="type">
                  <SelectValue placeholder="Tipo de cuenta" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ACCOUNT_TYPE_LABELS)
                    .filter(([value]) => value !== "legacy" && value !== "investment")
                    .map(([value, label]) => (
                      <SelectItem key={value} value={value}>{label}</SelectItem>
                    ))}
                  {account?.type === "savings" && (
                    <SelectItem value="investment">Cuenta de Inversión</SelectItem>
                  )}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="currency">Moneda</Label>
              <Select
                name="currency"
                value={selectedCurrency}
                onValueChange={(value) => setSelectedCurrency(value as Account["currency"])}
              >
                <SelectTrigger id="currency">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ARS">ARS</SelectItem>
                  <SelectItem value="USD">USD</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-3">
            <MultiCurrencyAmounts
              key={`${account?.id ?? "new"}-${selectedCurrency}`}
              exchangeRates={exchangeRates}
              initialValues={openingAmounts}
              onValuesChange={setOpeningAmounts}
            />
            <div className="space-y-2">
              <Label htmlFor="initial_balance_date">Fecha del saldo</Label>
              <Input
                id="initial_balance_date"
                name="initial_balance_date"
                type="date"
                defaultValue={account?.initial_balance_date ?? today}
                required
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="color">Color</Label>
            <div className="flex items-center gap-3">
              <Input
                id="color"
                name="color"
                type="color"
                defaultValue={account?.color ?? "#6B7280"}
                className="h-10 w-16 cursor-pointer rounded-md border p-1"
              />
              <span className="text-sm text-muted-foreground">Color para identificar la cuenta</span>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="notes">Notas</Label>
            <Textarea
              id="notes"
              name="notes"
              defaultValue={account?.notes || ""}
              placeholder="Notas adicionales..."
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="impacts_balance">Impacta en el balance</Label>
              <p className="text-xs text-muted-foreground">
                Conserva el saldo y el historial, pero permite excluir la cuenta de los balances globales.
              </p>
            </div>
            <Switch
              id="impacts_balance"
              checked={impactsBalance}
              onCheckedChange={setImpactsBalance}
            />
          </div>

          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div className="space-y-0.5">
              <Label htmlFor="is_active">Cuenta activa</Label>
              <p className="text-xs text-muted-foreground">
                Las cuentas inactivas conservan su historial pero no admiten nuevos movimientos.
              </p>
            </div>
            <Switch
              id="is_active"
              checked={isActive}
              onCheckedChange={setIsActive}
            />
          </div>

          {selectedType === "credit_card" && (
            <p className="rounded-md bg-muted/50 p-3 text-xs text-muted-foreground">
              En tarjetas, un saldo negativo representa deuda y uno positivo representa crédito a favor.
            </p>
          )}

          <div className="flex gap-3">
            <Button type="submit" disabled={isSubmitting || !selectedType} className="flex-1">
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {account ? "Actualizar" : "Crear"} Cuenta
            </Button>
            <Button type="button" variant="outline" onClick={() => setOpen(false)}>
              Cancelar
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
