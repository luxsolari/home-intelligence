"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Search } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { Switch } from "@/components/ui/switch"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { useToast } from "@/hooks/use-toast"
import { settleDualInvestment } from "@/lib/actions/investments"
import { todayDateOnly } from "./constants"
import type { AssetView, DualInvestmentView } from "@/lib/types"

interface DualInvestmentSettleDialogProps {
  dualInvestment: DualInvestmentView
  heldAssets: AssetView[] // posiciones cripto abiertas en la misma cartera
  open: boolean
  onOpenChange: (open: boolean) => void
}

type CoinResult = { id: string; symbol: string; name: string }

// Mismo par únicamente: si se ejecuta, el próximo ciclo apunta de vuelta al
// activo origen; si no, sigue apuntando a la misma contraparte.
function nextCyclePairLabel(dualInvestment: DualInvestmentView, exercised: boolean) {
  if (exercised) {
    const label = dualInvestment.source_asset?.ticker || dualInvestment.source_asset?.name || "el activo origen"
    const nextDirection = dualInvestment.direction === "sell_high" ? "Buy Low" : "Sell High"
    return `${nextDirection} · ${label}`
  }
  const label = dualInvestment.counter_ticker || dualInvestment.counter_name || "la misma contraparte"
  const nextDirection = dualInvestment.direction === "sell_high" ? "Sell High" : "Buy Low"
  return `${nextDirection} · ${label}`
}

export function DualInvestmentSettleDialog({ dualInvestment, heldAssets, open, onOpenChange }: DualInvestmentSettleDialogProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [busy, setBusy] = useState(false)

  const [exercised, setExercised] = useState(false)
  const [settledQuantity, setSettledQuantity] = useState("")
  const [settledAssetMode, setSettledAssetMode] = useState<"existing" | "new">("existing")
  const [settledAssetId, setSettledAssetId] = useState(dualInvestment.source_asset_id)
  const [newAssetName, setNewAssetName] = useState("")
  const [newCoin, setNewCoin] = useState<CoinResult | null>(null)
  const [newQuery, setNewQuery] = useState("")
  const [newResults, setNewResults] = useState<CoinResult[]>([])
  const [searching, setSearching] = useState(false)
  const [settledAt, setSettledAt] = useState(todayDateOnly())
  const [notes, setNotes] = useState("")

  const [autoCompound, setAutoCompound] = useState(false)
  const [nextStrike, setNextStrike] = useState("")
  const [nextApy, setNextApy] = useState("")
  const [nextSettlementDate, setNextSettlementDate] = useState("")

  const otherHeldAssets = heldAssets.filter((a) => a.type === "crypto")

  async function searchCoin() {
    if (newQuery.trim().length < 2) return
    setSearching(true)
    try {
      const res = await fetch(`/api/cotizaciones/crypto/search?query=${encodeURIComponent(newQuery.trim())}`)
      const json = await res.json()
      setNewResults(json.success ? (json.data as CoinResult[]) : [])
    } catch {
      setNewResults([])
    } finally {
      setSearching(false)
    }
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (settledAssetMode === "new" && !newAssetName.trim()) {
      toast({ title: "Ingresá el nombre del nuevo activo", variant: "destructive" })
      return
    }
    setBusy(true)
    try {
      const result = await settleDualInvestment({
        dualInvestmentId: dualInvestment.id,
        exercised,
        settledQuantity: Number.parseFloat(settledQuantity) || 0,
        settledAssetId: settledAssetMode === "existing" ? settledAssetId : null,
        newAsset: settledAssetMode === "new"
          ? { name: newAssetName.trim(), ticker: newCoin?.symbol ?? null, coinId: newCoin?.id ?? null }
          : null,
        settledAt,
        notes: notes.trim() || null,
        autoCompound: autoCompound
          ? {
              strikePrice: Number.parseFloat(nextStrike) || 0,
              apy: Number.parseFloat(nextApy) || 0,
              settlementDate: nextSettlementDate,
              notes: null,
            }
          : null,
      })
      if (!result.success) {
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      onOpenChange(false)
      router.refresh()
      toast({ title: "Inversión dual liquidada" })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">Liquidar inversión dual</DialogTitle>
          <DialogDescription>Registrá el resultado y, si corresponde, configurá el próximo ciclo.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="flex items-center justify-between border p-3">
            <div>
              <Label className="text-sm">¿Se ejecutó (exercised)?</Label>
              <p className="text-[11px] text-muted-foreground">Activá esto si el precio cruzó el strike y se convirtió a la contraparte.</p>
            </div>
            <Switch checked={exercised} onCheckedChange={setExercised} />
          </div>

          <div className="space-y-2">
            <Label className="text-xs">Cantidad final recibida (principal + rendimiento)</Label>
            <Input type="number" step="0.00000001" min="0" value={settledQuantity} onChange={(e) => setSettledQuantity(e.target.value)} required />
          </div>

          <div className="space-y-2">
            <Label className="text-xs">¿En qué activo se acreditó?</Label>
            <Select value={settledAssetMode} onValueChange={(v) => setSettledAssetMode(v as "existing" | "new")}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="existing">Un activo que ya tengo</SelectItem>
                <SelectItem value="new">Un activo nuevo (no lo tenía)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {settledAssetMode === "existing" ? (
            <div className="space-y-2">
              <Label className="text-xs">Activo</Label>
              <Select value={settledAssetId} onValueChange={setSettledAssetId}>
                <SelectTrigger><SelectValue placeholder="Elegí un activo" /></SelectTrigger>
                <SelectContent>
                  {otherHeldAssets.map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.name} ({a.ticker})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : (
            <div className="space-y-2 border p-3">
              <Label className="text-xs">Buscar cripto</Label>
              <div className="flex gap-2">
                <Input
                  value={newQuery}
                  onChange={(e) => setNewQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); searchCoin() } }}
                  placeholder="usdt, bitcoin…"
                />
                <Button pending={searching} type="button" variant="outline" size="icon" aria-label="Buscar moneda" onClick={searchCoin} disabled={searching}>
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </Button>
              </div>
              {newResults.length > 0 && (
                <div className="max-h-36 overflow-y-auto border">
                  {newResults.map((c) => (
                    <button key={c.id} type="button"
                      onClick={() => { setNewCoin(c); if (!newAssetName.trim()) setNewAssetName(`${c.symbol} en spot`); setNewResults([]); setNewQuery("") }}
                      className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm hover:bg-muted">
                      <span>{c.name}</span><span className="font-mono text-xs text-muted-foreground">{c.symbol}</span>
                    </button>
                  ))}
                </div>
              )}
              <Input value={newAssetName} onChange={(e) => setNewAssetName(e.target.value)} placeholder="Nombre del activo" maxLength={120} required={settledAssetMode === "new"} />
            </div>
          )}

          <div className="space-y-2">
            <Label className="text-xs">Fecha de liquidación</Label>
            <Input type="date" value={settledAt} onChange={(e) => setSettledAt(e.target.value)} />
          </div>

          <div className="space-y-2">
            <Label htmlFor="settle-notes">Notas</Label>
            <Textarea id="settle-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
          </div>

          <div className="space-y-3 border p-3">
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-sm">¿Se reinvirtió automáticamente (auto-compound)?</Label>
                <p className="text-[11px] text-muted-foreground">Renueva la liquidación en un nuevo ciclo, mismo par: {nextCyclePairLabel(dualInvestment, exercised)}.</p>
              </div>
              <Switch checked={autoCompound} onCheckedChange={setAutoCompound} />
            </div>
            {autoCompound && (
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-2">
                  <Label className="text-xs">Nuevo strike (USD)</Label>
                  <Input type="number" step="0.00000001" min="0" value={nextStrike} onChange={(e) => setNextStrike(e.target.value)} required={autoCompound} />
                </div>
                <div className="space-y-2">
                  <Label className="text-xs">Nuevo APY (%)</Label>
                  <Input type="number" step="0.01" min="0" value={nextApy} onChange={(e) => setNextApy(e.target.value)} required={autoCompound} />
                </div>
                <div className="col-span-2 space-y-2">
                  <Label className="text-xs">Nueva fecha de liquidación</Label>
                  <Input type="date" value={nextSettlementDate} onChange={(e) => setNextSettlementDate(e.target.value)} required={autoCompound} />
                </div>
              </div>
            )}
          </div>

          <DialogFooter>
            <Button pending={busy} type="submit" disabled={busy} className="gap-2">
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              Liquidar
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
