"use client"

import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Plus, Loader2 } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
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
import { createAccount, updateAccount } from "@/lib/actions/accounts"
import { setInvestmentOpeningCash } from "@/lib/actions/investments"
import { fmtArs, fmtUsd, todayDateOnly } from "./constants"
import type { Account, CurrencyType } from "@/lib/types"

interface CarteraFormProps {
  cartera?: Account
  openingArs?: number
  openingUsd?: number
  currentCash?: { ars: number; usd: number }
  trigger?: ReactNode
}

export function CarteraForm({ cartera, openingArs, openingUsd, currentCash, trigger }: CarteraFormProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [name, setName] = useState(cartera?.name ?? "")
  const [currency, setCurrency] = useState<CurrencyType>(cartera?.currency ?? "USD")
  const [color, setColor] = useState(cartera?.color ?? "#7C3AED")
  const [notes, setNotes] = useState(cartera?.notes ?? "")
  const [cashArs, setCashArs] = useState(openingArs != null ? String(openingArs) : "")
  const [cashUsd, setCashUsd] = useState(openingUsd != null ? String(openingUsd) : "")

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    setLoading(true)
    try {
      const input = {
        name: name.trim(),
        type: "investment" as const,
        currency,
        initial_balance: 0,
        initial_balance_date: cartera?.initial_balance_date ?? todayDateOnly(),
        impacts_balance: false,
        color,
        icon: cartera?.icon ?? "trending-up",
        is_active: cartera?.is_active ?? true,
        notes: notes.trim() ? notes.trim() : null,
      }

      const result = cartera
        ? await updateAccount(cartera.id, input)
        : await createAccount(input)

      if (!result.success) {
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      if ("pending" in result && result.pending) {
        toast({ title: "Solicitud enviada", description: "Pendiente de aprobación del administrador." })
        setOpen(false)
        return
      }

      const accountId = cartera?.id ?? result.data?.id
      const ars = Number.parseFloat(cashArs) || 0
      const usd = Number.parseFloat(cashUsd) || 0
      if (accountId && (cartera || ars !== 0 || usd !== 0)) {
        const openingResult = await setInvestmentOpeningCash({ accountId, amountArs: ars, amountUsd: usd })
        if (!openingResult.success) {
          toast({ title: "Error", description: openingResult.error, variant: "destructive" })
          return
        }
      }

      setOpen(false)
      router.refresh()
      toast({ title: cartera ? "Cartera actualizada" : "Cartera creada" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm" className="gap-2">
            <Plus className="h-4 w-4" /> Nueva Cartera
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="app-privacy-scope max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display">{cartera ? "Editar cartera" : "Nueva cartera de inversión"}</DialogTitle>
          <DialogDescription>
            Plataforma o cuenta donde mantenés efectivo y posiciones (Binance, Nexo, IOL…).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="cartera-name">Nombre *</Label>
            <Input id="cartera-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={100} placeholder="Binance" />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Moneda principal</Label>
              <Select value={currency} onValueChange={(v) => setCurrency(v as CurrencyType)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="USD">USD</SelectItem>
                  <SelectItem value="ARS">ARS</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="cartera-color">Color</Label>
              <Input id="cartera-color" type="color" value={color} onChange={(e) => setColor(e.target.value)} className="h-10 w-full cursor-pointer p-1" />
            </div>
          </div>

          <div className="space-y-3 border p-3">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Efectivo inicial en la cartera</p>
            {cartera && currentCash && (
              <p className="privacy-sensitive text-[11px] text-muted-foreground">
                Efectivo actual: {fmtArs(currentCash.ars)} ARS · {fmtUsd(currentCash.usd)} USD
              </p>
            )}
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="cash-usd" className="text-xs">Efectivo USD</Label>
                <Input id="cash-usd" type="number" step="0.01" min="0" value={cashUsd} onChange={(e) => setCashUsd(e.target.value)} placeholder="0.00" />
              </div>
              <div className="space-y-1">
                <Label htmlFor="cash-ars" className="text-xs">Efectivo ARS</Label>
                <Input id="cash-ars" type="number" step="0.01" min="0" value={cashArs} onChange={(e) => setCashArs(e.target.value)} placeholder="0.00" />
              </div>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Efectivo que ya tenías en la plataforma antes de empezar a registrar. No afecta el balance global.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="cartera-notes">Notas</Label>
            <Textarea id="cartera-notes" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={2000} rows={2} />
          </div>

          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              {cartera ? "Guardar" : "Crear cartera"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
