"use client"

import { useInvestmentRequest } from "./operation-request"

import { useEffect, useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { ArrowDownToLine, ArrowUpFromLine, ArrowLeftRight, ArrowRightLeft, ChevronDown, CreditCard, Gift, Landmark, Loader2 } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/floating"
import { DualInvestmentForm } from "./dual-investment"
import { getAccountBalance } from "@/features/accounts/actions"

import { Button, Input, Label } from "@/components/ui/form-basics"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import {
  Dialog,
  useDialogState,
  type DialogControlProps,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { OperationAdjustments, useOperationAdjustments } from "./operation-adjustments"
import { OperationPreview, QuoteReference } from "./operation-preview"
import { toast } from "@/lib/toast"
import type { Account, AssetView, Category, InvestmentRates } from "@/lib/types"
import { RATE_LABELS, fmtArs, fmtByCurrency, fmtUsd, todayDateOnly, type RateKey } from "./constants"

interface CashFlowDialogProps extends DialogControlProps {
  assets?: AssetView[]
  rates?: InvestmentRates
  mode: "deposit" | "withdraw"
  investmentAccounts: Account[]
  counterpartyAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  defaultInvestmentId?: string
  trigger?: ReactNode
}

export function CashFlowDialog({
  assets = [], rates,
  mode,
  investmentAccounts,
  counterpartyAccounts,
  investmentCashByAccount,
  defaultInvestmentId,
  trigger,
  open: controlledOpen, onOpenChange, onCloseAutoFocus,
}: CashFlowDialogProps) {
  const router = useRouter()
  const submit = useInvestmentRequest()
  const [open, setOpen] = useDialogState({ open: controlledOpen, onOpenChange })
  const [loading, setLoading] = useState(false)

  const [investmentId, setInvestmentId] = useState(defaultInvestmentId ?? investmentAccounts[0]?.id ?? "")
  const [counterpartyId, setCounterpartyId] = useState(counterpartyAccounts[0]?.id ?? "")
  const [amount, setAmount] = useState("")
  const [date, setDate] = useState(todayDateOnly())
  const [counterpartyBalance, setCounterpartyBalance] = useState<{ accountId: string; balance: number | null } | null>(null)

  const isDeposit = mode === "deposit"
  // Bank/cash accounts define one currency; portfolios accept ARS and USD.
  const currency = (counterpartyAccounts.find((a) => a.id === counterpartyId)?.currency ?? "ARS") as "ARS" | "USD"

  useEffect(() => {
    if (!open || !counterpartyId) return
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

  function handleOpenChange(nextOpen: boolean) {
    setCounterpartyBalance(null)
    setOpen(nextOpen)
  }

  const investmentCash = investmentCashByAccount[investmentId]
  const investmentAvailable = investmentCash != null ? (currency === "ARS" ? investmentCash.ars : investmentCash.usd) : null
  const selectedCounterpartyBalance = counterpartyBalance?.accountId === counterpartyId ? counterpartyBalance.balance : null
  const amountNum = Number.parseFloat(amount) || 0
  // Mirror the server withdrawal check for early feedback. Deposit balance
  // hints are informational because deposits have no source minimum.
  const overBudget = !isDeposit && investmentAvailable != null && amountNum > investmentAvailable + 1e-6
  const counterpartyLow = isDeposit && selectedCounterpartyBalance != null && amountNum > selectedCounterpartyBalance + 1e-6

  const adjustments = useOperationAdjustments({ accountId: investmentId, assets, accounts: investmentAccounts, cash: investmentCash,
    rate: rates?.crypto ?? 0, historical: date !== todayDateOnly(), cashDelta: { ars: currency === "ARS" ? (isDeposit ? amountNum : -amountNum) : 0, usd: currency === "USD" ? (isDeposit ? amountNum : -amountNum) : 0 } })

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (adjustments.invalid || adjustments.overBudget) { toast({ title: "Revisá las comisiones y el cashback", description: "Completá los datos y verificá los saldos antes de guardar.", variant: "destructive" }); return }
    setLoading(true)
    try {
      const payload = {
        investmentAccountId: investmentId,
        counterpartyAccountId: counterpartyId,
        currency,
        amount: Number.parseFloat(amount) || 0,
        date,
        notes: null,
        extras: adjustments.toInput(),
      }
      const result = isDeposit
        ? await submit("depositToInvestment", payload)
        : await submit("withdrawFromInvestment", payload)
      if (!result.success) {
        if (result.conflict) router.refresh()
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setOpen(false)
      setAmount(""); adjustments.reset()
      router.refresh()
      toast({ title: isDeposit ? "Depósito registrado" : "Retiro registrado" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog warnOnUnsavedChanges onDiscard={() => {
      setInvestmentId(defaultInvestmentId ?? investmentAccounts[0]?.id ?? ""); setCounterpartyId(counterpartyAccounts[0]?.id ?? "")
      setAmount(""); setDate(todayDateOnly()); setCounterpartyBalance(null); adjustments.reset()
    }} open={open} onOpenChange={handleOpenChange}>
      {controlledOpen === undefined && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="app-privacy-scope max-h-[90vh] sm:max-w-md overflow-y-auto">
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
            <Select value={counterpartyId} onValueChange={(id) => {
              setCounterpartyBalance(null)
              setCounterpartyId(id)
            }}>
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
            <Input id="cf-date" type="date" value={date} onChange={(e) => { adjustments.keepActualValues(); setDate(e.target.value) }} />
          </div>

          <OperationPreview cashLabel="Efectivo en la cartera" cash={investmentAvailable} cashDelta={(isDeposit ? 1 : -1) * amountNum - (currency === "ARS" ? adjustments.cashFees.ars : adjustments.cashFees.usd)} currency={currency} />
          <OperationPreview cashLabel={isDeposit ? "Cuenta de origen" : "Cuenta de destino"} cash={selectedCounterpartyBalance} cashDelta={(isDeposit ? -1 : 1) * amountNum} currency={currency} />
          <OperationAdjustments draft={adjustments} />
          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading || overBudget || adjustments.invalid || adjustments.overBudget} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {isDeposit ? "Depositar" : "Retirar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface CarteraCardDialogProps extends DialogControlProps {
  incomeCategories?: Category[]
  assets?: AssetView[]
  rates?: InvestmentRates
  mode: "expense" | "income"
  investmentAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  categories: Category[]
  defaultAccountId?: string
  trigger?: ReactNode
}

export function CarteraCardDialog({ assets = [], rates, incomeCategories = [], mode, investmentAccounts, investmentCashByAccount, categories, defaultAccountId, trigger, open: controlledOpen, onOpenChange, onCloseAutoFocus }: CarteraCardDialogProps) {
  const router = useRouter()
  const submit = useInvestmentRequest()
  const [open, setOpen] = useDialogState({ open: controlledOpen, onOpenChange })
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

  const overBudget = isExpense && currentCash != null && Number(amount) > currentCash + 1e-6

  const adjustments = useOperationAdjustments({ accountId, assets, accounts: investmentAccounts, cash: selectedCash,
    rate: rates?.crypto ?? 0, historical: date !== todayDateOnly(), allowCashback: isExpense, incomeCategories,
    cashDelta: { ars: currency === "ARS" ? (isExpense ? -Number(amount) || 0 : Number(amount) || 0) : 0, usd: currency === "USD" ? (isExpense ? -Number(amount) || 0 : Number(amount) || 0) : 0 } })

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (adjustments.invalid || adjustments.overBudget) { toast({ title: "Revisá las comisiones y el cashback", description: "Completá los datos y verificá los saldos antes de guardar.", variant: "destructive" }); return }
    setLoading(true)
    try {
      const payload = {
        accountId,
        currency,
        amount: Number.parseFloat(amount) || 0,
        categoryId,
        date,
        notes: notes.trim() || null,
        extras: adjustments.toInput(),
      }
      const result = isExpense ? await submit("registerCashExpense", payload) : await submit("registerCashIncome", payload)
      if (!result.success) {
        if (result.conflict) router.refresh()
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setOpen(false)
      setAmount(""); adjustments.reset()
      setNotes("")
      router.refresh()
      toast({ title: isExpense ? "Gasto registrado" : "Ingreso registrado" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog warnOnUnsavedChanges onDiscard={() => {
      setAccountId(defaultAccountId ?? investmentAccounts[0]?.id ?? ""); setCurrency("ARS"); setCategoryId(categories[0]?.id ?? "")
      setAmount(""); setNotes(""); setDate(todayDateOnly()); adjustments.reset()
    }} open={open} onOpenChange={setOpen}>
      {controlledOpen === undefined && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="app-privacy-scope max-h-[90vh] sm:max-w-md overflow-y-auto">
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

          <div className="space-y-2"><Label className="text-xs">Fecha</Label><Input type="date" value={date} onChange={(e) => { adjustments.keepActualValues(); setDate(e.target.value) }} /></div>
          <div className="space-y-2"><Label className="text-xs">Notas</Label><Input value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} placeholder="Opcional" /></div>

          <OperationPreview cash={currentCash} cashDelta={(isExpense ? -1 : 1) * (Number(amount) || 0) - (currency === "ARS" ? adjustments.cashFees.ars : adjustments.cashFees.usd)} currency={currency} />
          {overBudget && <p className="text-xs text-destructive">Supera el efectivo disponible en la cartera.</p>}
          <OperationAdjustments draft={adjustments} />
          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading || !accountId || !categoryId || overBudget || adjustments.invalid || adjustments.overBudget} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {isExpense ? "Registrar gasto" : "Registrar ingreso"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface ConversionDialogProps extends DialogControlProps {
  assets?: AssetView[]
  investmentAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  rates: InvestmentRates
  defaultInvestmentId?: string
  trigger?: ReactNode
}

export function ConversionDialog({ assets = [], investmentAccounts, investmentCashByAccount, rates, defaultInvestmentId, trigger, open: controlledOpen, onOpenChange, onCloseAutoFocus }: ConversionDialogProps) {
  const router = useRouter()
  const submit = useInvestmentRequest()
  const [open, setOpen] = useDialogState({ open: controlledOpen, onOpenChange })
  const [loading, setLoading] = useState(false)

  const [accountId, setAccountId] = useState(defaultInvestmentId ?? investmentAccounts[0]?.id ?? "")
  const [fromCurrency, setFromCurrency] = useState<"ARS" | "USD">("ARS")
  const [amountFrom, setAmountFrom] = useState("")
  const [manualAmountTo, setManualAmountTo] = useState<string | null>(null)
  const [rateKey, setRateKey] = useState<RateKey>("crypto")
  const [date, setDate] = useState(todayDateOnly())

  const toCurrency = fromCurrency === "ARS" ? "USD" : "ARS"

  const cash = investmentCashByAccount[accountId]
  const available = cash != null ? (fromCurrency === "ARS" ? cash.ars : cash.usd) : null
  const amountFromNum = Number.parseFloat(amountFrom) || 0
  const overBudget = available != null && amountFromNum > available + 1e-6

  const selectedRate = rates[rateKey]
  const calculatedAmount = selectedRate > 0 && amountFromNum > 0
    ? (fromCurrency === "ARS" ? amountFromNum / selectedRate : amountFromNum * selectedRate).toFixed(2) : ""
  const amountTo = manualAmountTo ?? calculatedAmount
  const targetCash = cash == null ? null : toCurrency === "ARS" ? cash.ars : cash.usd

  const adjustments = useOperationAdjustments({ accountId, assets, accounts: investmentAccounts, cash,
    rate: rates[rateKey], historical: date !== todayDateOnly(), cashDelta: { ars: fromCurrency === "ARS" ? -amountFromNum : Number(amountTo) || 0, usd: fromCurrency === "USD" ? -amountFromNum : Number(amountTo) || 0 } })

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (adjustments.invalid || adjustments.overBudget) { toast({ title: "Revisá las comisiones y el cashback", description: "Completá los datos y verificá los saldos antes de guardar.", variant: "destructive" }); return }
    setLoading(true)
    try {
      const result = await submit("convertCash", {
        accountId,
        fromCurrency,
        toCurrency,
        amountFrom: Number.parseFloat(amountFrom) || 0,
        amountTo: Number.parseFloat(amountTo) || 0,
        date,
        notes: null,
        extras: adjustments.toInput(),
      })
      if (!result.success) {
        if (result.conflict) router.refresh()
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setOpen(false)
      setAmountFrom(""); adjustments.reset(); setManualAmountTo(null)
      router.refresh()
      toast({ title: "Conversión registrada" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog warnOnUnsavedChanges onDiscard={() => {
      setAccountId(defaultInvestmentId ?? investmentAccounts[0]?.id ?? ""); setFromCurrency("ARS"); setRateKey("crypto")
      setAmountFrom(""); setManualAmountTo(null); setDate(todayDateOnly()); adjustments.reset()
    }} open={open} onOpenChange={setOpen}>
      {controlledOpen === undefined && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="app-privacy-scope max-h-[90vh] sm:max-w-md overflow-y-auto">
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
            <Select value={fromCurrency} onValueChange={(v) => { setFromCurrency(v as "ARS" | "USD"); setManualAmountTo(null) }}>
              <SelectTrigger className="w-24"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="ARS">ARS</SelectItem><SelectItem value="USD">USD</SelectItem></SelectContent>
            </Select>
          </div>

          <div className="flex justify-center text-muted-foreground"><ArrowLeftRight className="h-4 w-4" /></div>

          <div className="flex items-end gap-2">
            <div className="flex-1 space-y-2">
              <Label className="text-xs">Recibís</Label>
              <Input type="number" step="0.01" min="0" value={amountTo} onChange={(e) => setManualAmountTo(e.target.value)} required placeholder="0.00" />
            </div>
            <div className="flex h-10 w-24 items-center justify-center border bg-muted/40 font-mono text-sm font-medium">{toCurrency}</div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Cotización automática</Label>
            <div className="flex flex-wrap gap-2">
              {(["oficial", "crypto", "mep"] as RateKey[]).map((key) => (
                <Button
                  key={key}
                  type="button"
                  variant={rateKey === key ? "default" : "outline"}
                  size="sm"
                  disabled={!rates[key]}
                  aria-pressed={rateKey === key}
                  onClick={() => { setRateKey(key); setManualAmountTo(null) }}
                  className="text-xs"
                >
                  {RATE_LABELS[key]} · {fmtArs(rates[key] || 0)}
                </Button>
              ))}
            </div>
          </div>

          {rates.references?.[rateKey] && <QuoteReference label={rates.references[rateKey].label} quote={{ recordedAt: rates.references[rateKey].recordedAt }} />}
          <p className="text-[11px] text-muted-foreground">{manualAmountTo !== null ? "Monto recibido ajustado a mano." : "El monto recibido se actualiza con la cantidad y la cotización elegida."}</p>
          <OperationPreview cash={available} cashDelta={-amountFromNum - (fromCurrency === "ARS" ? adjustments.cashFees.ars : adjustments.cashFees.usd)} currency={fromCurrency} />
          <OperationPreview cash={targetCash} cashDelta={(Number(amountTo) || 0) - (toCurrency === "ARS" ? adjustments.cashFees.ars : adjustments.cashFees.usd)} currency={toCurrency} />
          <div className="space-y-2">
            <Label htmlFor="conv-date" className="text-xs">Fecha</Label>
            <Input id="conv-date" type="date" value={date} onChange={(e) => { adjustments.keepActualValues(); setDate(e.target.value) }} />
          </div>

          <OperationAdjustments draft={adjustments} />
          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading || overBudget || adjustments.invalid || adjustments.overBudget} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />} Convertir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface TransferBetweenDialogProps extends DialogControlProps {
  assets?: AssetView[]
  rates?: InvestmentRates
  investmentAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  defaultFromId?: string
  trigger?: ReactNode
}

export function TransferBetweenDialog({ assets = [], rates, investmentAccounts, investmentCashByAccount, defaultFromId, trigger, open: controlledOpen, onOpenChange, onCloseAutoFocus }: TransferBetweenDialogProps) {
  const router = useRouter()
  const submit = useInvestmentRequest()
  const [open, setOpen] = useDialogState({ open: controlledOpen, onOpenChange })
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

  const adjustments = useOperationAdjustments({ accountId: fromId, assets, accounts: investmentAccounts, cash: fromCash,
    rate: rates?.crypto ?? 0, historical: date !== todayDateOnly(), cashDelta: { ars: currency === "ARS" ? -amountNum : 0, usd: currency === "USD" ? -amountNum : 0 } })

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (adjustments.invalid || adjustments.overBudget) { toast({ title: "Revisá las comisiones y el cashback", description: "Completá los datos y verificá los saldos antes de guardar.", variant: "destructive" }); return }
    setLoading(true)
    try {
      const result = await submit("transferBetweenInvestmentAccounts", {
        fromAccountId: fromId,
        toAccountId: toId,
        currency,
        amount: Number.parseFloat(amount) || 0,
        date,
        notes: null,
        extras: adjustments.toInput(),
      })
      if (!result.success) {
        if (result.conflict) router.refresh()
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setOpen(false)
      setAmount(""); adjustments.reset()
      router.refresh()
      toast({ title: "Transferencia registrada" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog warnOnUnsavedChanges onDiscard={() => {
      setFromId(defaultFromId ?? investmentAccounts[0]?.id ?? ""); setToId(investmentAccounts.find((a) => a.id !== (defaultFromId ?? investmentAccounts[0]?.id))?.id ?? "")
      setCurrency("USD"); setAmount(""); setDate(todayDateOnly()); adjustments.reset()
    }} open={open} onOpenChange={setOpen}>
      {controlledOpen === undefined && <DialogTrigger asChild>{trigger}</DialogTrigger>}
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="app-privacy-scope max-h-[90vh] sm:max-w-md overflow-y-auto">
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

          <OperationPreview cashLabel="Cartera de origen" cash={fromAvailable} cashDelta={-amountNum - (currency === "ARS" ? adjustments.cashFees.ars : adjustments.cashFees.usd)} currency={currency} />
          <OperationPreview cashLabel="Cartera de destino" cash={toAvailable} cashDelta={amountNum} currency={currency} />
          <div className="space-y-2">
            <Label htmlFor="tb-date" className="text-xs">Fecha</Label>
            <Input id="tb-date" type="date" value={date} onChange={(e) => { adjustments.keepActualValues(); setDate(e.target.value) }} />
          </div>

          <OperationAdjustments draft={adjustments} />
          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading || !toId || overBudget || adjustments.invalid || adjustments.overBudget} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />} Transferir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

interface InvestmentOperationsMenuProps {
  assets: AssetView[]
  rates: InvestmentRates
  investmentAccounts: Account[]
  counterpartyAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  expenseCategories: Category[]
  incomeCategories: Category[]
  defaultAccountId?: string
}

export function InvestmentOperationsMenu({ assets, rates, investmentAccounts, counterpartyAccounts, investmentCashByAccount, expenseCategories, incomeCategories, defaultAccountId }: InvestmentOperationsMenuProps) {
  const [action, setAction] = useState<"expense" | "income" | "deposit" | "withdraw" | "convert" | "between" | "dual" | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  function dialogControl(kind: NonNullable<typeof action>) {
    return { open: action === kind,
      onOpenChange: (open: boolean) => { if (!open) setAction((current) => current === kind ? null : current) },
      onCloseAutoFocus: (event: Event) => { event.preventDefault(); triggerRef.current?.focus() },
    }
  }
  return <>
    <DropdownMenu>
      <DropdownMenuTrigger asChild><Button ref={triggerRef} variant="outline" size="sm" className="gap-2">Operaciones<ChevronDown className="h-3.5 w-3.5" /></Button></DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-64 max-w-[calc(100vw-2rem)]" onCloseAutoFocus={(event) => { if (action) event.preventDefault() }}>
        <DropdownMenuLabel>Pagos e ingresos</DropdownMenuLabel>
        {expenseCategories.length > 0 && <DropdownMenuItem onSelect={() => setAction("expense")}><CreditCard className="mr-2 h-4 w-4" />Gasto en efectivo</DropdownMenuItem>}
        {incomeCategories.length > 0 && <DropdownMenuItem onSelect={() => setAction("income")}><Gift className="mr-2 h-4 w-4" />Ingreso en efectivo</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuLabel>Movimientos de efectivo</DropdownMenuLabel>
        {counterpartyAccounts.length > 0 && <>
          <DropdownMenuItem onSelect={() => setAction("deposit")}><ArrowDownToLine className="mr-2 h-4 w-4" />Depositar</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setAction("withdraw")}><ArrowUpFromLine className="mr-2 h-4 w-4" />Retirar</DropdownMenuItem>
        </>}
        <DropdownMenuItem onSelect={() => setAction("convert")}><ArrowLeftRight className="mr-2 h-4 w-4" />Convertir moneda</DropdownMenuItem>
        {investmentAccounts.length > 1 && <DropdownMenuItem onSelect={() => setAction("between")}><ArrowRightLeft className="mr-2 h-4 w-4" />Entre carteras</DropdownMenuItem>}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => setAction("dual")}><Landmark className="mr-2 h-4 w-4" />Inversión dual</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {expenseCategories.length > 0 && <CarteraCardDialog {...dialogControl("expense")} incomeCategories={incomeCategories} assets={assets} rates={rates} mode="expense" investmentAccounts={investmentAccounts} investmentCashByAccount={investmentCashByAccount} categories={expenseCategories} defaultAccountId={defaultAccountId} />}
    {incomeCategories.length > 0 && <CarteraCardDialog {...dialogControl("income")} incomeCategories={incomeCategories} assets={assets} rates={rates} mode="income" investmentAccounts={investmentAccounts} investmentCashByAccount={investmentCashByAccount} categories={incomeCategories} defaultAccountId={defaultAccountId} />}
    <DualInvestmentForm {...dialogControl("dual")} accounts={defaultAccountId ? investmentAccounts.filter((account) => account.id === defaultAccountId) : investmentAccounts} assets={assets} defaultAccountId={defaultAccountId} />
    {counterpartyAccounts.length > 0 && <>
      <CashFlowDialog {...dialogControl("deposit")} assets={assets} rates={rates} mode="deposit" investmentAccounts={investmentAccounts} counterpartyAccounts={counterpartyAccounts} defaultInvestmentId={defaultAccountId} investmentCashByAccount={investmentCashByAccount} />
      <CashFlowDialog {...dialogControl("withdraw")} assets={assets} rates={rates} mode="withdraw" investmentAccounts={investmentAccounts} counterpartyAccounts={counterpartyAccounts} defaultInvestmentId={defaultAccountId} investmentCashByAccount={investmentCashByAccount} />
    </>}
    <ConversionDialog {...dialogControl("convert")} assets={assets} investmentAccounts={investmentAccounts} defaultInvestmentId={defaultAccountId} investmentCashByAccount={investmentCashByAccount} rates={rates} />
    {investmentAccounts.length > 1 && <TransferBetweenDialog {...dialogControl("between")} assets={assets} rates={rates} investmentAccounts={investmentAccounts} defaultFromId={defaultAccountId} investmentCashByAccount={investmentCashByAccount} />}
  </>
}
