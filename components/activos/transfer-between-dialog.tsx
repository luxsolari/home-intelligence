"use client"

import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Loader2, ArrowRightLeft } from "lucide-react"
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
import { transferBetweenInvestmentAccounts } from "@/lib/actions/investments"
import { fmtArs, fmtUsd, todayDateOnly } from "./constants"
import type { Account } from "@/lib/types"

interface TransferBetweenDialogProps {
  investmentAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  defaultFromId?: string
  trigger: ReactNode
}

function fmtByCurrency(currency: "ARS" | "USD", amount: number): string {
  return currency === "ARS" ? fmtArs(amount) : fmtUsd(amount)
}

export function TransferBetweenDialog({ investmentAccounts, investmentCashByAccount, defaultFromId, trigger }: TransferBetweenDialogProps) {
  const router = useRouter()
  const { toast } = useToast()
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
