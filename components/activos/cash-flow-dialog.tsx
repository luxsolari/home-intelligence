"use client"

import { useState, type ReactNode } from "react"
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
import { depositToInvestment, withdrawFromInvestment } from "@/lib/actions/investments"
import { todayDateOnly } from "./constants"
import type { Account } from "@/lib/types"

interface CashFlowDialogProps {
  mode: "deposit" | "withdraw"
  investmentAccounts: Account[]
  counterpartyAccounts: Account[]
  defaultInvestmentId?: string
  trigger: ReactNode
}

export function CashFlowDialog({
  mode,
  investmentAccounts,
  counterpartyAccounts,
  defaultInvestmentId,
  trigger,
}: CashFlowDialogProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [investmentId, setInvestmentId] = useState(defaultInvestmentId ?? investmentAccounts[0]?.id ?? "")
  const [counterpartyId, setCounterpartyId] = useState(counterpartyAccounts[0]?.id ?? "")
  const [currency, setCurrency] = useState<"ARS" | "USD">("USD")
  const [amount, setAmount] = useState("")
  const [date, setDate] = useState(todayDateOnly())

  const isDeposit = mode === "deposit"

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
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-serif">{isDeposit ? "Depositar en cartera" : "Retirar de cartera"}</DialogTitle>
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
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-xs">Moneda</Label>
              <Select value={currency} onValueChange={(v) => setCurrency(v as "ARS" | "USD")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="USD">USD</SelectItem>
                  <SelectItem value="ARS">ARS</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Monto</Label>
              <Input type="number" step="0.01" min="0" value={amount} onChange={(e) => setAmount(e.target.value)} required placeholder="0.00" />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="cf-date" className="text-xs">Fecha</Label>
            <Input id="cf-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={loading} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {isDeposit ? "Depositar" : "Retirar"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
