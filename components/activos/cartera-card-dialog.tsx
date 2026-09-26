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
import { registerCashExpense, registerCashIncome } from "@/lib/actions/investments"
import { fmtArs, fmtUsd, todayDateOnly } from "./constants"
import type { Account, Category } from "@/lib/types"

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
  const { toast } = useToast()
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
