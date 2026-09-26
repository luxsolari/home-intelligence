"use client"

import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Loader2, ArrowLeftRight } from "lucide-react"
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
import { convertCash } from "@/lib/actions/investments"
import { RATE_LABELS, fmtArs, fmtUsd, todayDateOnly, type RateKey } from "./constants"
import type { Account, InvestmentRates } from "@/lib/types"

interface ConversionDialogProps {
  investmentAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  rates: InvestmentRates
  defaultInvestmentId?: string
  trigger: ReactNode
}

function fmtByCurrency(currency: "ARS" | "USD", amount: number): string {
  return currency === "ARS" ? fmtArs(amount) : fmtUsd(amount)
}

export function ConversionDialog({ investmentAccounts, investmentCashByAccount, rates, defaultInvestmentId, trigger }: ConversionDialogProps) {
  const router = useRouter()
  const { toast } = useToast()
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
