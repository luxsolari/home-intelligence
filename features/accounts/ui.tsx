"use client"

import { useMemo, useState, type CSSProperties } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { ArrowRight, Loader2, MoreHorizontal, Pencil, Plus, Trash2 } from "lucide-react"
import { MultiCurrencyAmounts } from "@/components/financial/money-inputs"
import { useTimeFormat, useTimezone } from "@/components/providers/preferences"
import { Button, Label, Input, Textarea } from "@/components/ui/form-basics"
import { Switch, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Badge, Card } from "@/components/ui/display"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/floating"
import { createAccount, deleteAccount, updateAccount } from "@/features/accounts/actions"
import { ACCOUNT_TYPE_LABELS, getAccountTypeLabel } from "@/lib/constants"
import { formatDateOnlyCompactAR, formatDateTimeInTZ, getDateOnlyInTZ } from "@/lib/date-utils"
import type { CurrencyAmounts } from "@/lib/money-utils"
import { logClientError, ACCOUNT_TYPE_BADGE_CLASS, cn, getUserBadgeStyle } from "@/lib/utils"
import { toast } from "@/lib/toast"
import type { Account, ExchangeRate } from "@/lib/types"

interface AccountFormProps {
  account?: Account
  currentBalance?: number
  trigger?: React.ReactNode
  exchangeRates?: ExchangeRate[]
}

export function AccountForm({ account, currentBalance, trigger, exchangeRates = [] }: AccountFormProps) {
  const router = useRouter()
  const timezone = useTimezone()
  const today = useMemo(() => getDateOnlyInTZ(new Date(), timezone), [timezone])
  const [open, setOpen] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [selectedType, setSelectedType] = useState<Account["type"] | "">(account?.type ?? "")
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
    const formData = new FormData(e.currentTarget)
    const amountDrafts = ["reference_ars", "reference_usd_oficial", "reference_usd_crypto"]
      .map((name) => String(formData.get(name) ?? ""))
    if (amountDrafts.some((draft) => draft !== "" && !Number.isFinite(Number(draft)))) {
      toast({ title: "Monto inválido", description: "Ingresá un monto válido para el saldo de referencia.", variant: "destructive" })
      return
    }
    setIsSubmitting(true)

    const data = {
      name:                 formData.get("name") as string,
      type:                 selectedType as Account["type"],
      currency:             selectedCurrency,
      initial_balance:      selectedCurrency === "ARS"
        ? openingAmounts.ars
        : formData.get("reference_usd_oficial") !== ""
          ? openingAmounts.usdOficial
          : openingAmounts.usdCrypto,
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
      <DialogContent className="app-privacy-scope max-w-md">
        <DialogHeader>
          <DialogTitle>{account ? "Editar Cuenta" : "Nueva Cuenta"}</DialogTitle>
          <DialogDescription>
            {account
              ? "Actualiza la identidad y el comportamiento financiero de la cuenta."
              : "Registra una cuenta y define cómo participa en los balances del hogar."}
          </DialogDescription>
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
                  const next = v as Account["type"]
                  setSelectedType(next)
                  if (next === "savings") setImpactsBalance(false)
                  if (next === "credit_card") setImpactsBalance(false)
                }}
                required
              >
                <SelectTrigger id="type">
                  <SelectValue placeholder="Tipo de cuenta" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => (
                    <SelectItem key={value} value={value}>{label}</SelectItem>
                  ))}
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
            {account && account.type !== "investment" && currentBalance != null && (
              <p className="privacy-sensitive text-[11px] text-muted-foreground">
                {account.type === "credit_card" && currentBalance < 0
                  ? "Deuda actual"
                  : account.type === "credit_card" && currentBalance > 0
                    ? "Crédito a favor"
                    : "Saldo actual"} ({account.currency}) antes de editar:{" "}
                {new Intl.NumberFormat("es-AR", {
                  style: "currency",
                  currency: account.currency,
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                }).format(account.type === "credit_card" ? Math.abs(currentBalance) : currentBalance)}
              </p>
            )}
            <MultiCurrencyAmounts
              key={`${account?.id ?? "new"}-${selectedCurrency}`}
              exchangeRates={exchangeRates}
              initialValues={openingAmounts}
              names={{ ars: "reference_ars", usdOficial: "reference_usd_oficial", usdCrypto: "reference_usd_crypto" }}
              allowNegative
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
                className="h-10 w-16 cursor-pointer border p-1"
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

          <div className="flex items-center justify-between gap-4 border p-3">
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

          <div className="flex items-center justify-between gap-4 border p-3">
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
            <p className="bg-muted/50 p-3 text-xs text-muted-foreground">
              En tarjetas, un saldo negativo representa deuda y uno positivo representa crédito a favor.
            </p>
          )}

          <div className="flex gap-3">
            <Button pending={isSubmitting} type="submit" disabled={isSubmitting || !selectedType} className="flex-1">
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

const ACCOUNT_TYPE_ORDER: Account["type"][] = [
  "cash",
  "bank",
  "digital_wallet",
  "savings",
  "credit_card",
]

const ACCOUNT_TYPE_SECTION_LABELS: Record<string, string> = {
  cash:           "Efectivo",
  bank:           "Cuentas Bancarias",
  digital_wallet: "Billeteras Digitales",
  savings:        "Reservas",
  credit_card:    "Tarjetas de Crédito",
}

interface AccountsListProps {
  accounts: Account[]
  isAdmin: boolean
  isViewer?: boolean
  balances?: Record<string, number>
  exchangeRates?: ExchangeRate[]
}

interface AccountCardProps {
  account: Account
  isAdmin: boolean
  isViewer: boolean
  balance?: number
  onDetails: (account: Account) => void
  exchangeRates: ExchangeRate[]
}

function AccountCard({ account, isAdmin, isViewer, balance, onDetails, exchangeRates }: AccountCardProps) {
  const router = useRouter()
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)

  const isCreditCard = account.type === "credit_card"

  async function handleDelete() {
    setIsDeleting(true)
    try {
      const result = await deleteAccount(account.id)
      if (result.success) {
        toast({
          title: result.pending ? "Solicitud enviada" : "Cuenta eliminada",
          description: result.pending
            ? "Se envió una solicitud de eliminación al administrador"
            : "La cuenta se eliminó correctamente",
        })
        router.refresh()
      } else {
        toast({ title: "Error", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error deleting account:", error)
      toast({ title: "Error", description: "Ocurrió un error inesperado", variant: "destructive" })
    } finally {
      setIsDeleting(false)
      setDeleteDialogOpen(false)
    }
  }

  return (
    <>
      <Card
        className="cursor-pointer p-4 transition-colors hover:bg-muted/40"
        onClick={() => onDetails(account)}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <span
              className="h-8 w-8 shrink-0 rounded-full flex items-center justify-center text-white text-xs font-bold"
              style={{ backgroundColor: account.color }}
            >
              {account.name.charAt(0).toUpperCase()}
            </span>
            <div className="min-w-0">
              <p className="privacy-sensitive truncate font-medium text-sm">{account.name}</p>
              <div className="mt-1 flex flex-wrap items-center gap-1">
                <Badge className={cn("text-[10px]", ACCOUNT_TYPE_BADGE_CLASS)}>
                  {getAccountTypeLabel(account.type)}
                </Badge>
                {account.creator && (
                  <Badge
                    variant="outline"
                    className="privacy-sensitive h-4 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                    style={getUserBadgeStyle(account.creator.avatar_color ?? undefined) as CSSProperties}
                  >
                    {account.creator.full_name}
                  </Badge>
                )}
              </div>
            </div>
          </div>

          <div className="flex items-start gap-2 shrink-0">
            {balance !== undefined && (
              <div className="text-right">
                <p className={cn(
                  "privacy-sensitive font-mono text-sm font-semibold",
                  isCreditCard && balance < 0 ? "text-destructive" : "text-foreground",
                )}>
                  {balance < 0 ? "-" : ""}{account.currency === "USD" ? "US$" : "$"}{Math.abs(balance).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                </p>
                <p className="text-[10px] text-muted-foreground">
                  {isCreditCard
                    ? balance < 0 ? "deuda" : balance > 0 ? "a favor" : "saldada"
                    : "saldo"}{" "}
                  {account.currency}
                </p>
              </div>
            )}
            {!isViewer && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                  <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label="Acciones de la cuenta">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                  <AccountForm
                    account={account}
                    currentBalance={balance}
                    exchangeRates={exchangeRates}
                    trigger={
                      <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                        <Pencil className="mr-2 h-4 w-4" />
                        Editar
                      </DropdownMenuItem>
                    }
                  />
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onSelect={() => setDeleteDialogOpen(true)}
                  >
                    <Trash2 className="mr-2 h-4 w-4" />
                    {isAdmin ? "Eliminar" : "Solicitar eliminación"}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </div>
        {!account.impacts_balance && (
          <Badge variant="secondary" className="mt-3 text-[10px]">
            Excluida del balance
          </Badge>
        )}
      </Card>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {isAdmin ? "¿Eliminar cuenta?" : "¿Solicitar eliminación?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {isAdmin
                ? `Esta acción eliminará "${account.name}" permanentemente. Las transacciones asociadas quedarán sin cuenta asignada.`
                : `Se enviará una solicitud al administrador para eliminar "${account.name}".`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDelete}
              disabled={isDeleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {isAdmin ? "Eliminar" : "Enviar solicitud"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  )
}

export function AccountsList({ accounts, isAdmin, isViewer = false, balances = {}, exchangeRates = [] }: AccountsListProps) {
  const [selectedAccount, setSelectedAccount] = useState<Account | null>(null)
  const [detailsOpen, setDetailsOpen] = useState(false)

  const visibleAccounts = accounts
  const grouped = ACCOUNT_TYPE_ORDER.reduce<Record<string, Account[]>>((acc, type) => {
    const filtered = visibleAccounts.filter((a) => a.type === type)
    if (filtered.length > 0) acc[type] = filtered
    return acc
  }, {})

  if (visibleAccounts.length === 0) {
    return (
      <div className="border border-dashed p-10 text-center text-muted-foreground">
        <p className="text-sm">No hay cuentas registradas.</p>
        <p className="mt-1 text-xs">Creá tu primera cuenta con el botón de arriba.</p>
      </div>
    )
  }

  return (
    <>
      <div className="space-y-6">
        {Object.entries(grouped).map(([type, typeAccounts]) => (
          <div key={type}>
            <h3 className="tri-section-heading mb-4">
              {ACCOUNT_TYPE_SECTION_LABELS[type]}
            </h3>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {typeAccounts.map((account) => (
                <AccountCard
                  key={account.id}
                  account={account}
                  isAdmin={isAdmin}
                  isViewer={isViewer}
                  balance={balances[account.id]}
                  exchangeRates={exchangeRates}
                  onDetails={(a) => { setSelectedAccount(a); setDetailsOpen(true) }}
                />
              ))}
            </div>
          </div>
        ))}
      </div>

      <AccountDetailsModal
        account={selectedAccount}
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        balance={balances[selectedAccount?.id ?? ""]}
      />
    </>
  )
}

// Detail view owned by the accounts list
interface AccountDetailsModalProps {
  account: Account | null
  open: boolean
  onOpenChange: (open: boolean) => void
  balance?: number
}

function AccountDetailsModal({ account, open, onOpenChange, balance }: AccountDetailsModalProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  if (!account) return null

  const isCreditCard = account.type === "credit_card"
  const currencySymbol = account.currency === "USD" ? "US$" : "$"

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-privacy-scope max-w-lg" overlayClassName="bg-black/45 backdrop-blur-sm">
        <DialogHeader>
          <DialogTitle className="privacy-sensitive font-display text-lg flex items-center gap-2">
            <span
              className="inline-block h-3 w-3 rounded-full shrink-0"
              style={{ backgroundColor: account.color }}
            />
            {account.name}
          </DialogTitle>
          <DialogDescription>
            Resumen de saldo, configuración y actividad de la cuenta.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          {/* Tipo + moneda + link a detalle */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap gap-2">
              <Badge className={cn("text-xs", ACCOUNT_TYPE_BADGE_CLASS)}>
                {getAccountTypeLabel(account.type)}
              </Badge>
              <Badge variant="outline" className="text-xs">{account.currency}</Badge>
              {!account.is_active && (
                <Badge variant="secondary" className="text-xs">Inactiva</Badge>
              )}
              {!account.impacts_balance && (
                <Badge variant="secondary" className="text-xs">Excluida del balance</Badge>
              )}
            </div>
            <Button variant="ghost" size="sm" className="h-7 gap-1 text-xs" asChild>
              <Link href={`/cuentas/${account.id}`}>
                Ver movimientos <ArrowRight className="h-3 w-3" />
              </Link>
            </Button>
          </div>

          {/* Saldo actual */}
          {balance !== undefined && (
            <div className="border-t pt-4">
              <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">
                {isCreditCard ? "Deuda actual" : "Saldo actual"}
              </p>
              <p className={cn(
                "privacy-sensitive font-mono text-2xl font-bold",
                isCreditCard && balance < 0 ? "text-destructive" : "",
              )}>
                {balance < 0 ? "-" : ""}{currencySymbol}{Math.abs(balance).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                <span className="ml-1 text-sm font-normal text-muted-foreground">{account.currency}</span>
              </p>
              {isCreditCard && balance < 0 && (
                <p className="mt-1 text-xs text-destructive">Monto pendiente de pago</p>
              )}
              {isCreditCard && balance > 0 && (
                <p className="mt-1 text-xs text-income">Crédito a favor</p>
              )}
            </div>
          )}

          {/* Saldo inicial */}
          <div className="border-t pt-4">
            <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Saldo inicial</p>
            <div className="space-y-1 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Monto</span>
                <span className="privacy-sensitive font-mono">
                  {currencySymbol}{Number(account.initial_balance).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Fecha</span>
                <span className="privacy-sensitive font-mono text-xs">
                  {formatDateOnlyCompactAR(account.initial_balance_date)}
                </span>
              </div>
            </div>
          </div>

          {account.notes && (
            <div className="border-t pt-4">
              <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Notas</p>
              <p className="privacy-sensitive text-sm text-muted-foreground">{account.notes}</p>
            </div>
          )}

          {/* Sistema */}
          <div className="border-t pt-4">
            <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">Información del Sistema</p>
            <div className="space-y-2 text-xs text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>Creada</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">
                    {formatDateTimeInTZ(account.created_at, timezone, { timeFormat })}
                  </span>
                  {account.creator && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(account.creator.avatar_color ?? undefined) as CSSProperties}
                    >
                      {account.creator.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span>Modificada</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">
                    {formatDateTimeInTZ(account.updated_at, timezone, { timeFormat })}
                  </span>
                  {account.updater && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(account.updater.avatar_color ?? undefined) as CSSProperties}
                    >
                      {account.updater.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="privacy-sensitive flex justify-between break-all font-mono text-[10px]">
                <span className="mr-2">ID</span>
                <span>{account.id}</span>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
