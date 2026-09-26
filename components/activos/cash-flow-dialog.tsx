"use client"

import { useEffect, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"
import { getAccountBalance } from "@/lib/actions/accounts"
import { depositToInvestment, withdrawFromInvestment } from "@/lib/actions/investments"
import { fmtArs, fmtUsd, todayDateOnly } from "./constants"
import type { Account } from "@/lib/types"

interface CashFlowDialogProps {
  mode: "deposit" | "withdraw"
  investmentAccounts: Account[]
  counterpartyAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  defaultInvestmentId?: string
  trigger: ReactNode
}

function fmtByCurrency(currency: "ARS" | "USD", amount: number): string {
  return currency === "ARS" ? fmtArs(amount) : fmtUsd(amount)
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
  const { toast } = useToast()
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
