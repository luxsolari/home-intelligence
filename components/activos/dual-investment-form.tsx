"use client"

import { useMemo, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Landmark, Loader2, Search } from "lucide-react"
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
import { createDualInvestment } from "@/lib/actions/investments"
import { todayDateOnly } from "./constants"
import type { Account, AssetView, DualInvestmentDirection } from "@/lib/types"

interface DualInvestmentFormProps {
  accounts: Account[] // carteras de inversión activas
  assets: AssetView[] // posiciones abiertas (se filtran a cripto con cantidad)
  defaultAccountId?: string
  trigger?: ReactNode
}

type CoinResult = { id: string; symbol: string; name: string }

export function DualInvestmentForm({ accounts, assets, defaultAccountId, trigger }: DualInvestmentFormProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [accountId, setAccountId] = useState(defaultAccountId ?? accounts[0]?.id ?? "")
  const [sourceAssetId, setSourceAssetId] = useState("")
  const [direction, setDirection] = useState<DualInvestmentDirection>("sell_high")
  const [principalQuantity, setPrincipalQuantity] = useState("")
  const [strikePrice, setStrikePrice] = useState("")
  const [apy, setApy] = useState("")
  const [subscribedAt, setSubscribedAt] = useState(todayDateOnly())
  const [settlementDate, setSettlementDate] = useState("")
  const [notes, setNotes] = useState("")

  const [counterCoin, setCounterCoin] = useState<CoinResult | null>(null)
  const [counterQuery, setCounterQuery] = useState("")
  const [counterResults, setCounterResults] = useState<CoinResult[]>([])
  const [searching, setSearching] = useState(false)

  const sourceOptions = useMemo(
    () => assets.filter((a) => a.account_id === accountId && a.type === "crypto" && a.quantity != null && a.quantity > 0),
    [assets, accountId],
  )
  const sourceAsset = sourceOptions.find((a) => a.id === sourceAssetId)
  const available = sourceAsset?.quantity ?? 0
  const principalNum = Number.parseFloat(principalQuantity) || 0
  const overAvailable = sourceAsset != null && principalNum > available + 1e-9

  async function searchCoin() {
    if (counterQuery.trim().length < 2) return
    setSearching(true)
    try {
      const res = await fetch(`/api/cotizaciones/crypto/search?query=${encodeURIComponent(counterQuery.trim())}`)
      const json = await res.json()
      setCounterResults(json.success ? (json.data as CoinResult[]) : [])
    } catch {
      setCounterResults([])
    } finally {
      setSearching(false)
    }
  }

  function reset() {
    setSourceAssetId(""); setPrincipalQuantity(""); setStrikePrice(""); setApy("")
    setSettlementDate(""); setNotes(""); setCounterCoin(null); setCounterQuery(""); setCounterResults([])
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    if (!sourceAssetId) {
      toast({ title: "Elegí el activo a bloquear", variant: "destructive" })
      return
    }
    setLoading(true)
    try {
      const result = await createDualInvestment({
        accountId,
        sourceAssetId,
        direction,
        principalQuantity: principalNum,
        strikePrice: Number.parseFloat(strikePrice) || 0,
        apy: Number.parseFloat(apy) || 0,
        counterCoinId: counterCoin?.id ?? null,
        counterTicker: counterCoin?.symbol ?? null,
        counterName: counterCoin?.name ?? null,
        subscribedAt,
        settlementDate,
        notes: notes.trim() || null,
      })
      if (!result.success) {
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setOpen(false)
      reset()
      router.refresh()
      toast({ title: "Inversión dual registrada" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm" className="gap-2">
            <Landmark className="h-4 w-4" /> Nueva inversión dual
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">Nueva inversión dual</DialogTitle>
          <DialogDescription>Definí el activo, la contraparte, el rendimiento y la fecha de liquidación.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Cartera *</Label>
              <Select value={accountId} onValueChange={(v) => { setAccountId(v); setSourceAssetId("") }}>
                <SelectTrigger><SelectValue placeholder="Elegí una cartera" /></SelectTrigger>
                <SelectContent>
                  {accounts.map((a) => <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Activo a bloquear *</Label>
              <Select value={sourceAssetId} onValueChange={setSourceAssetId} disabled={sourceOptions.length === 0}>
                <SelectTrigger><SelectValue placeholder={sourceOptions.length === 0 ? "Sin cripto disponible" : "Elegí un activo"} /></SelectTrigger>
                <SelectContent>
                  {sourceOptions.map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.name} ({a.quantity} {a.ticker})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label className="text-xs">
                Cantidad a bloquear {sourceAsset ? `(disponible: ${available} ${sourceAsset.ticker ?? ""})` : ""}
              </Label>
              {sourceAsset && (
                <button
                  type="button"
                  className="text-[11px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                  onClick={() => setPrincipalQuantity(String(available))}
                >
                  Usar todo
                </button>
              )}
            </div>
            <Input
              type="number" step="0.00000001" min="0" value={principalQuantity}
              onChange={(e) => setPrincipalQuantity(e.target.value)} required disabled={!sourceAsset}
            />
            {overAvailable && <p className="text-[11px] text-destructive">Supera la cantidad disponible del activo</p>}
          </div>

          <div className="space-y-2">
            <Label>Dirección</Label>
            <Select value={direction} onValueChange={(v) => setDirection(v as DualInvestmentDirection)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="sell_high">Sell High (vender arriba del precio actual)</SelectItem>
                <SelectItem value="buy_low">Buy Low (comprar abajo del precio actual)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-xs">Precio strike (USD)</Label>
              <Input type="number" step="0.00000001" min="0" value={strikePrice} onChange={(e) => setStrikePrice(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">APY estimado (%)</Label>
              <Input type="number" step="0.01" min="0" value={apy} onChange={(e) => setApy(e.target.value)} required />
            </div>
          </div>

          <div className="space-y-2 border p-3">
            <Label className="text-xs">Contraparte si se ejecuta (opcional)</Label>
            <div className="flex gap-2">
              <Input
                value={counterQuery}
                onChange={(e) => setCounterQuery(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); searchCoin() } }}
                placeholder="usdt, bitcoin…"
              />
              <Button pending={searching} type="button" variant="outline" size="icon" aria-label="Buscar moneda" onClick={searchCoin} disabled={searching}>
                {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              </Button>
            </div>
            {counterResults.length > 0 && (
              <div className="max-h-36 overflow-y-auto border">
                {counterResults.map((c) => (
                  <button key={c.id} type="button"
                    onClick={() => { setCounterCoin(c); setCounterResults([]); setCounterQuery("") }}
                    className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm hover:bg-muted">
                    <span>{c.name}</span><span className="font-mono text-xs text-muted-foreground">{c.symbol}</span>
                  </button>
                ))}
              </div>
            )}
            {counterCoin && (
              <p className="text-xs text-muted-foreground">
                Contraparte: <span className="font-medium text-foreground">{counterCoin.name} ({counterCoin.symbol})</span>
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-xs">Fecha de suscripción</Label>
              <Input type="date" value={subscribedAt} onChange={(e) => setSubscribedAt(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Fecha de liquidación *</Label>
              <Input type="date" value={settlementDate} onChange={(e) => setSettlementDate(e.target.value)} required />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="dual-notes">Notas</Label>
            <Textarea id="dual-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
          </div>

          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading || !sourceAsset || overAvailable} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Registrar inversión dual
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
