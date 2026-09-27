"use client"

import { useEffect, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { ArrowLeftRight, ArrowRightLeft, Loader2 } from "lucide-react"
import { getAccountBalance } from "@/features/accounts/actions"
import {
  convertCash,
  depositToInvestment,
  registerCashExpense,
  registerCashIncome,
  transferBetweenInvestmentAccounts,
  withdrawFromInvestment,
} from "@/features/investments/actions/portfolio"
import { Button, Input, Label } from "@/components/ui/form-basics"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { toast } from "@/lib/toast"
import type { Account, Category, InvestmentRates } from "@/lib/types"
import { RATE_LABELS, fmtArs, fmtByCurrency, fmtUsd, todayDateOnly, type RateKey } from "./constants"

interface CashFlowDialogProps {
  mode: "deposit" | "withdraw"
  investmentAccounts: Account[]
  counterpartyAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  defaultInvestmentId?: string
  trigger: ReactNode
}

export function CashFlowDialog({
  mode,
  investmentAccounts,
  counterpartyAccounts,
  investmentCashByAccount,
  defaultInvestmentId,
  trigger,
}: CashFlowDialogProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [investmentId, setInvestmentId] = useState(defaultInvestmentId ?? investmentAccounts[0]?.id ?? "")
  const [counterpartyId, setCounterpartyId] = useState(counterpartyAccounts[0]?.id ?? "")
  const [amount, setAmount] = useState("")
  const [date, setDate] = useState(todayDateOnly())
  const [counterpartyBalance, setCounterpartyBalance] = useState<{ accountId: string; balance: number | null } | null>(null)

  const isDeposit = mode === "deposit"
  // La moneda la define la cuenta (banco/efectivo) que es monomoneda; la cartera
  // multi-moneda acepta cualquiera de las dos.
  const currency = (counterpartyAccounts.find((a) => a.id === counterpartyId)?.currency ?? "ARS") as "ARS" | "USD"

  useEffect(() => {
    if (!open || !counterpartyId) { setCounterpartyBalance(null); return }
    let cancelled = false
    getAccountBalance(counterpartyId)
      .then((result) => {
        if (!cancelled) setCounterpartyBalance({ accountId: counterpartyId, balance: result.success ? result.balance : null })
      })
      .catch(() => {
        if (!cancelled) setCounterpartyBalance({ accountId: counterpartyId, balance: null })
      })
    return () => { cancelled = true }
  }, [open, counterpartyId])

  const investmentCash = investmentCashByAccount[investmentId]
  const investmentAvailable = investmentCash != null ? (currency === "ARS" ? investmentCash.ars : investmentCash.usd) : null
  const selectedCounterpartyBalance = counterpartyBalance?.accountId === counterpartyId ? counterpartyBalance.balance : null
  const amountNum = Number.parseFloat(amount) || 0
  // El retiro de la cartera se valida server-side (getAccountCash) — acá replicamos
  // el mismo chequeo para avisar antes de enviar. El depósito no exige saldo mínimo
  // en la cuenta de origen, así que del lado del depósito es solo informativo.
  const overBudget = !isDeposit && investmentAvailable != null && amountNum > investmentAvailable + 1e-6
  const counterpartyLow = isDeposit && selectedCounterpartyBalance != null && amountNum > selectedCounterpartyBalance + 1e-6

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    try {
      const payload = {
        investmentAccountId: investmentId,
        counterpartyAccountId: counterpartyId,
        currency,
        amount: Number.parseFloat(amount) || 0,
        date,
        notes: null,
      }
      const result = isDeposit
        ? await depositToInvestment(payload)
        : await withdrawFromInvestment(payload)
      if (!result.success) {
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setOpen(false)
      setAmount("")
      router.refresh()
      toast({ title: isDeposit ? "Depósito registrado" : "Retiro registrado" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="app-privacy-scope max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">{isDeposit ? "Depositar en cartera" : "Retirar de cartera"}</DialogTitle>
          <DialogDescription>
            {isDeposit
              ? "Transferir efectivo de una cuenta hacia la cartera de inversión."
              : "Transferir efectivo de la cartera hacia una cuenta."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Cartera</Label>
            <Select value={investmentId} onValueChange={setInvestmentId}>
              <SelectTrigger><SelectValue placeholder="Cartera" /></SelectTrigger>
              <SelectContent>
                {investmentAccounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {investmentAvailable != null && (
              <p className="privacy-sensitive text-[11px] text-muted-foreground">
                Efectivo actual ({currency}): {fmtByCurrency(currency, investmentAvailable)}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label>{isDeposit ? "Cuenta de origen" : "Cuenta de destino"}</Label>
            <Select value={counterpartyId} onValueChange={setCounterpartyId}>
              <SelectTrigger><SelectValue placeholder="Cuenta" /></SelectTrigger>
              <SelectContent>
                {counterpartyAccounts.map((a) => (
                  <SelectItem key={a.id} value={a.id}>{a.name} · {a.currency}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            {counterpartyId && (
              <p className="privacy-sensitive text-[11px] text-muted-foreground">
                Saldo actual ({currency}): {counterpartyBalance?.accountId !== counterpartyId
                  ? "consultando…"
                  : selectedCounterpartyBalance == null
                    ? "no disponible"
                    : fmtByCurrency(currency, selectedCounterpartyBalance)}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Monto ({currency})</Label>
            <Input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0.00" />
            <p className={`text-[11px] ${overBudget ? "text-destructive" : "text-muted-foreground"}`}>
              {overBudget
                ? "Supera el efectivo disponible en la cartera."
                : counterpartyLow
                  ? "Por encima del saldo registrado en la cuenta de origen (no bloquea el depósito)."
                  : "La moneda la define la cuenta seleccionada. Para cambiar de moneda dentro de la cartera, usá “Convertir”."}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="cf-date" className="text-xs">Fecha</Label>
            <Input id="cf-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>

          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading || overBudget} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {isDeposit ? "Depositar" : "Retirar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface CarteraCardDialogProps {
  mode: "expense" | "income"
  investmentAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  categories: Category[]
  defaultAccountId?: string
  trigger: ReactNode
}

export function CarteraCardDialog({ mode, investmentAccounts, investmentCashByAccount, categories, defaultAccountId, trigger }: CarteraCardDialogProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [accountId, setAccountId] = useState(defaultAccountId ?? investmentAccounts[0]?.id ?? "")
  const [currency, setCurrency] = useState<"ARS" | "USD">("ARS")
  const [amount, setAmount] = useState("")
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? "")
  const [date, setDate] = useState(todayDateOnly())
  const [notes, setNotes] = useState("")

  const isExpense = mode === "expense"
  const selectedCash = investmentCashByAccount[accountId]
  const currentCash = selectedCash == null ? null : currency === "ARS" ? selectedCash.ars : selectedCash.usd

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    try {
      const payload = {
        accountId,
        currency,
        amount: Number.parseFloat(amount) || 0,
        categoryId,
        date,
        notes: notes.trim() || null,
      }
      const result = isExpense ? await registerCashExpense(payload) : await registerCashIncome(payload)
      if (!result.success) {
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setOpen(false)
      setAmount("")
      setNotes("")
      router.refresh()
      toast({ title: isExpense ? "Gasto registrado" : "Ingreso registrado" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="app-privacy-scope max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">{isExpense ? "Gasto en efectivo" : "Ingreso en efectivo"}</DialogTitle>
          <DialogDescription>
            {isExpense
              ? "Un gasto pagado con el efectivo sin desplegar de la cartera (ej. tarjeta virtual)."
              : "Un ingreso (ej. cashback) acreditado como efectivo en la cartera."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Cartera</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger><SelectValue placeholder="Cartera" /></SelectTrigger>
              <SelectContent>
                {investmentAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
              </SelectContent>
            </Select>
            <p className="privacy-sensitive text-[11px] text-muted-foreground">
              Efectivo actual ({currency}): {currentCash == null
                ? "no disponible"
                : currency === "ARS" ? fmtArs(currentCash) : fmtUsd(currentCash)}
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-xs">Moneda</Label>
              <Select value={currency} onValueChange={(v) => setCurrency(v as "ARS" | "USD")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="ARS">ARS</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Monto</Label>
              <Input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0.00" />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Categoría</Label>
            <Select value={categoryId} onValueChange={setCategoryId}>
              <SelectTrigger><SelectValue placeholder="Categoría" /></SelectTrigger>
              <SelectContent>{categories.map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          </div>

          <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
          <div className="space-y-2"><Label className="text-xs">Notas</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="Opcional" /></div>

          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading || !accountId || !categoryId} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {isExpense ? "Registrar gasto" : "Registrar ingreso"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface ConversionDialogProps {
  investmentAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  rates: InvestmentRates
  defaultInvestmentId?: string
  trigger: ReactNode
}

export function ConversionDialog({ investmentAccounts, investmentCashByAccount, rates, defaultInvestmentId, trigger }: ConversionDialogProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [accountId, setAccountId] = useState(defaultInvestmentId ?? investmentAccounts[0]?.id ?? "")
  const [fromCurrency, setFromCurrency] = useState<"ARS" | "USD">("ARS")
  const [amountFrom, setAmountFrom] = useState("")
  const [amountTo, setAmountTo] = useState("")
  const [date, setDate] = useState(todayDateOnly())

  const toCurrency = fromCurrency === "ARS" ? "USD" : "ARS"

  const cash = investmentCashByAccount[accountId]
  const available = cash != null ? (fromCurrency === "ARS" ? cash.ars : cash.usd) : null
  const amountFromNum = Number.parseFloat(amountFrom) || 0
  const overBudget = available != null && amountFromNum > available + 1e-6

  // Rellena "Recibís" a partir de "Entregás" usando una cotización, para no
  // obligar al usuario a calcular la conversión a mano.
  function applyRate(key: RateKey) {
    const rate = rates[key]
    if (!rate || rate <= 0 || amountFromNum <= 0) return
    const converted = fromCurrency === "ARS" ? amountFromNum / rate : amountFromNum * rate
    setAmountTo(converted.toFixed(2))
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    try {
      const result = await convertCash({
        accountId,
        fromCurrency,
        toCurrency,
        amountFrom: Number.parseFloat(amountFrom) || 0,
        amountTo: Number.parseFloat(amountTo) || 0,
        date,
        notes: null,
      })
      if (!result.success) {
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setOpen(false)
      setAmountFrom(""); setAmountTo("")
      router.refresh()
      toast({ title: "Conversión registrada" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="app-privacy-scope max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Convertir efectivo</DialogTitle>
          <DialogDescription>Cambiar ARS↔USD dentro de la misma cartera.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Cartera</Label>
            <Select value={accountId} onValueChange={setAccountId}>
              <SelectTrigger><SelectValue placeholder="Cartera" /></SelectTrigger>
              <SelectContent>
                {investmentAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {available != null && (
              <p className={`privacy-sensitive text-[11px] ${overBudget ? "text-destructive" : "text-muted-foreground"}`}>
                Efectivo disponible ({fromCurrency}): {fmtByCurrency(fromCurrency, available)}
                {overBudget && " · supera el efectivo disponible"}
              </p>
            )}
          </div>

          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-2">
              <Label className="text-xs">Entregás</Label>
              <Input type="number" step="0.01" min="0" value={amountFrom} onChange={(e) => setAmountFrom(e.target.value)} required placeholder="0.00" />
            </div>
            <Select value={fromCurrency} onValueChange={(v) => setFromCurrency(v as "ARS" | "USD")}>
              <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="ARS">ARS</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
            </Select>
          </div>

          <div className="flex justify-center text-muted-foreground"><ArrowLeftRight className="h-4 w-4" /></div>

          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-2">
              <Label className="text-xs">Recibís</Label>
              <Input type="number" step="0.01" min="0" value={amountTo} onChange={(e) => setAmountTo(e.target.value)} required placeholder="0.00" />
            </div>
            <div className="flex h-10 w-24 items-center justify-center border bg-muted/40 font-mono text-sm font-medium">{toCurrency}</div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Completar con cotización</Label>
            <div className="flex flex-wrap gap-2">
              {(["oficial", "crypto", "mep"] as RateKey[]).map((key) => (
                <Button
                  key={key}
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={amountFromNum <= 0 || !rates[key]}
                  onClick={() => applyRate(key)}
                  className="text-xs"
                >
                  {RATE_LABELS[key]} · {fmtArs(rates[key] || 0)}
                </Button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="conv-date" className="text-xs">Fecha</Label>
            <Input id="conv-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>

          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading || overBudget} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />} Convertir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface TransferBetweenDialogProps {
  investmentAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  defaultFromId?: string
  trigger: ReactNode
}

export function TransferBetweenDialog({ investmentAccounts, investmentCashByAccount, defaultFromId, trigger }: TransferBetweenDialogProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [fromId, setFromId] = useState(defaultFromId ?? investmentAccounts[0]?.id ?? "")
  const [toId, setToId] = useState(investmentAccounts.find((a) => a.id !== (defaultFromId ?? investmentAccounts[0]?.id))?.id ?? "")
  const [currency, setCurrency] = useState<"ARS" | "USD">("USD")
  const [amount, setAmount] = useState("")
  const [date, setDate] = useState(todayDateOnly())

  const toOptions = investmentAccounts.filter((a) => a.id !== fromId)

  const fromCash = investmentCashByAccount[fromId]
  const fromAvailable = fromCash != null ? (currency === "ARS" ? fromCash.ars : fromCash.usd) : null
  const toCash = investmentCashByAccount[toId]
  const toAvailable = toCash != null ? (currency === "ARS" ? toCash.ars : toCash.usd) : null
  const amountNum = Number.parseFloat(amount) || 0
  const overBudget = fromAvailable != null && amountNum > fromAvailable + 1e-6

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    try {
      const result = await transferBetweenInvestmentAccounts({
        fromAccountId: fromId,
        toAccountId: toId,
        currency,
        amount: Number.parseFloat(amount) || 0,
        date,
        notes: null,
      })
      if (!result.success) {
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setOpen(false)
      setAmount("")
      router.refresh()
      toast({ title: "Transferencia registrada" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className="app-privacy-scope max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">Transferir entre carteras</DialogTitle>
          <DialogDescription>Mover efectivo de una cartera de inversión a otra.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label>Desde</Label>
            <Select value={fromId} onValueChange={(v) => { setFromId(v); if (v === toId) setToId("") }}>
              <SelectTrigger><SelectValue placeholder="Cartera origen" /></SelectTrigger>
              <SelectContent>
                {investmentAccounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {fromAvailable != null && (
              <p className="privacy-sensitive text-[11px] text-muted-foreground">Efectivo disponible ({currency}): {fmtByCurrency(currency, fromAvailable)}</p>
            )}
          </div>

          <div className="flex justify-center text-muted-foreground"><ArrowRightLeft className="h-4 w-4" /></div>

          <div className="space-y-2">
            <Label>Hacia</Label>
            <Select value={toId} onValueChange={setToId}>
              <SelectTrigger><SelectValue placeholder="Cartera destino" /></SelectTrigger>
              <SelectContent>
                {toOptions.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {toAvailable != null && (
              <p className="privacy-sensitive text-[11px] text-muted-foreground">Efectivo actual ({currency}): {fmtByCurrency(currency, toAvailable)}</p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-xs">Moneda</Label>
              <Select value={currency} onValueChange={(v) => setCurrency(v as "ARS" | "USD")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="ARS">ARS</SelectItem></SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Monto</Label>
              <Input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0.00" />
            </div>
          </div>
          {overBudget && <p className="text-[11px] text-destructive">Supera el efectivo disponible en la cartera de origen.</p>}

          <div className="space-y-2">
            <Label htmlFor="tb-date" className="text-xs">Fecha</Label>
            <Input id="tb-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>

          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading || !toId || overBudget} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />} Transferir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
