"use client"

import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Plus, Loader2, Search } from "lucide-react"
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
import { createAsset } from "@/lib/actions/investments"
import { ASSET_TYPE_LABELS, ASSET_TYPE_ORDER, fmtArs, fmtUsd, todayDateOnly } from "./constants"
import { PATRIMONIO_ACCOUNT_ID } from "@/lib/constants"
import type { Account, AssetType } from "@/lib/types"

interface AssetFormProps {
  accounts: Account[] // carteras de inversión
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  defaultAccountId?: string
  trigger?: ReactNode
}

type CoinResult = { id: string; symbol: string; name: string }

export function AssetForm({ accounts, investmentCashByAccount, defaultAccountId, trigger }: AssetFormProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [accountId, setAccountId] = useState(defaultAccountId ?? accounts[0]?.id ?? PATRIMONIO_ACCOUNT_ID)
  const [type, setType] = useState<AssetType>("crypto")

  // Carteras + opción Patrimonio para activos sin plataforma.
  const accountOptions = [
    ...accounts.map((a) => ({ id: a.id, name: a.name })),
    ...(accounts.some((a) => a.id === PATRIMONIO_ACCOUNT_ID)
      ? []
      : [{ id: PATRIMONIO_ACCOUNT_ID, name: "Patrimonio (sin plataforma)" }]),
  ]
  const [name, setName] = useState("")
  const [ticker, setTicker] = useState("")
  const [coin, setCoin] = useState<CoinResult | null>(null)
  const [quantity, setQuantity] = useState("")
  const [costCurrency, setCostCurrency] = useState<"ARS" | "USD">("USD")
  const [costAmount, setCostAmount] = useState("")
  const [unitPriceCurrency, setUnitPriceCurrency] = useState<"ARS" | "USD">("ARS")
  const [unitPrice, setUnitPrice] = useState("")
  const [statedArs, setStatedArs] = useState("")
  const [statedUsd, setStatedUsd] = useState("")
  const [cedearRatio, setCedearRatio] = useState("")
  const [funding, setFunding] = useState<"cash" | "external">("cash")
  const [openedAt, setOpenedAt] = useState(todayDateOnly())
  const [notes, setNotes] = useState("")

  // Búsqueda de cripto
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<CoinResult[]>([])
  const [searching, setSearching] = useState(false)

  const isStated = type === "real_estate" || type === "hard_asset"
  const selectedCash = investmentCashByAccount[accountId]
  const availableCash = selectedCash == null ? null : costCurrency === "ARS" ? selectedCash.ars : selectedCash.usd

  async function runSearch() {
    if (query.trim().length < 2) return
    setSearching(true)
    try {
      const res = await fetch(`/api/cotizaciones/crypto/search?query=${encodeURIComponent(query.trim())}`)
      const json = await res.json()
      setResults(json.success ? (json.data as CoinResult[]) : [])
    } catch {
      setResults([])
    } finally {
      setSearching(false)
    }
  }

  function pickCoin(c: CoinResult) {
    setCoin(c)
    setTicker(c.symbol)
    if (!name.trim()) setName(`${c.symbol} en spot`)
    setResults([])
    setQuery("")
  }

  function reset() {
    setName(""); setTicker(""); setCoin(null); setQuantity(""); setCostAmount("")
    setUnitPrice(""); setStatedArs(""); setStatedUsd(""); setCedearRatio(""); setNotes("")
    setQuery(""); setResults([])
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (!accountId) {
      toast({ title: "Elegí una cartera", variant: "destructive" })
      return
    }
    setLoading(true)
    try {
      const result = await createAsset({
        accountId,
        type,
        name: name.trim(),
        ticker: ticker.trim() || null,
        coinId: coin?.id ?? null,
        coinSymbol: coin?.symbol ?? null,
        coinName: coin?.name ?? null,
        quantity: isStated ? null : Number.parseFloat(quantity) || null,
        costCurrency,
        costAmount: Number.parseFloat(costAmount) || 0,
        currentUnitPriceArs: unitPriceCurrency === "ARS" && unitPrice ? Number.parseFloat(unitPrice) : null,
        currentUnitPriceUsd: unitPriceCurrency === "USD" && unitPrice ? Number.parseFloat(unitPrice) : null,
        statedValueArs: statedArs ? Number.parseFloat(statedArs) : null,
        statedValueUsd: statedUsd ? Number.parseFloat(statedUsd) : null,
        cedearRatio: cedearRatio ? Number.parseFloat(cedearRatio) : null,
        notes: notes.trim() || null,
        openedAt,
        funding: isStated ? "external" : funding,
      })

      if (!result.success) {
        toast({ title: "Error", description: result.error, variant: "destructive" })
        return
      }
      setOpen(false)
      reset()
      router.refresh()
      toast({ title: "Activo registrado" })
    } finally {
      setLoading(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" className="gap-2">
            <Plus className="h-4 w-4" /> Nuevo Activo
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="app-privacy-scope max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">Nuevo activo</DialogTitle>
          <DialogDescription>Registrá la posición, su costo base y la valuación inicial.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label>Cartera *</Label>
              <Select value={accountId} onValueChange={setAccountId}>
                <SelectTrigger><SelectValue placeholder="Elegí una cartera" /></SelectTrigger>
                <SelectContent>
                  {accountOptions.map((a) => (
                    <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {!isStated && funding === "cash" && accountId !== PATRIMONIO_ACCOUNT_ID && (
                <p className="privacy-sensitive text-[11px] text-muted-foreground">
                  Efectivo actual ({costCurrency}): {availableCash == null
                    ? "no disponible"
                    : costCurrency === "ARS" ? fmtArs(availableCash) : fmtUsd(availableCash)}
                </p>
              )}
            </div>
            <div className="space-y-2">
              <Label>Tipo</Label>
              <Select
                value={type}
                onValueChange={(v) => {
                  const t = v as AssetType
                  setType(t)
                  // Inmuebles / físicos no requieren plataforma: van a Patrimonio.
                  if (t === "real_estate" || t === "hard_asset") setAccountId(PATRIMONIO_ACCOUNT_ID)
                }}
              >
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ASSET_TYPE_ORDER.map((t) => (
                    <SelectItem key={t} value={t}>{ASSET_TYPE_LABELS[t]}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {type === "crypto" && (
            <div className="space-y-2 border p-3">
              <Label className="text-xs">Buscar cripto</Label>
              <div className="flex gap-2">
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); runSearch() } }}
                  placeholder="bitcoin, usdt, eth…"
                />
                <Button pending={searching} type="button" variant="outline" size="icon" aria-label="Buscar activo" onClick={runSearch} disabled={searching}>
                  {searching ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                </Button>
              </div>
              {results.length > 0 && (
                <div className="max-h-40 overflow-y-auto border">
                  {results.map((c) => (
                    <button key={c.id} type="button" onClick={() => pickCoin(c)}
                      className="flex w-full items-center justify-between px-3 py-1.5 text-left text-sm hover:bg-muted">
                      <span>{c.name}</span>
                      <span className="font-mono text-xs text-muted-foreground">{c.symbol}</span>
                    </button>
                  ))}
                </div>
              )}
              {coin && (
                <p className="text-xs text-muted-foreground">
                  Seleccionado: <span className="font-medium text-foreground">{coin.name} ({coin.symbol})</span>
                  {" "}— se agregará a tus criptos seguidas si no estaba.
                </p>
              )}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="asset-name">Nombre *</Label>
            <Input id="asset-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120}
              placeholder={isStated ? "Depto Palermo" : "BTC en spot"} />
          </div>

          {!isStated && (
            <div className="grid grid-cols-2 gap-3">
              {type !== "crypto" && (
                <div className="space-y-2">
                  <Label htmlFor="asset-ticker">Ticker</Label>
                  <Input id="asset-ticker" value={ticker} onChange={(e) => setTicker(e.target.value)} maxLength={30} placeholder="AAPL" />
                </div>
              )}
              <div className="space-y-2">
                <Label htmlFor="asset-qty">Cantidad</Label>
                <Input id="asset-qty" type="number" step="0.00000001" min="0" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="0" />
              </div>
            </div>
          )}

          {(type === "stock" || type === "cedear" || type === "fci" || type === "bond") && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs">Precio actual por unidad</Label>
                <Input type="number" step="0.00000001" min="0" value={unitPrice} onChange={(e) => setUnitPrice(e.target.value)} placeholder="opcional" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Moneda del precio</Label>
                <Select value={unitPriceCurrency} onValueChange={(v) => setUnitPriceCurrency(v as "ARS" | "USD")}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ARS">ARS</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {type === "cedear" && (
                <div className="space-y-2">
                  <Label className="text-xs">Ratio CEDEAR</Label>
                  <Input type="number" step="0.0001" min="0" value={cedearRatio} onChange={(e) => setCedearRatio(e.target.value)} placeholder="ej: 20" />
                </div>
              )}
            </div>
          )}

          {isStated && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label className="text-xs">Valor declarado USD</Label>
                <Input type="number" step="0.01" min="0" value={statedUsd} onChange={(e) => setStatedUsd(e.target.value)} placeholder="0.00" />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">Valor declarado ARS</Label>
                <Input type="number" step="0.01" min="0" value={statedArs} onChange={(e) => setStatedArs(e.target.value)} placeholder="0.00" />
              </div>
            </div>
          )}

          {!isStated && (
            <div className="space-y-2">
              <Label>Financiación</Label>
              <Select value={funding} onValueChange={(v) => setFunding(v as "cash" | "external")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Comprado con efectivo de la cartera</SelectItem>
                  <SelectItem value="external">Ya lo tenía / externo (no descuenta efectivo)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label className="text-xs">Costo {funding === "external" || isStated ? "(base)" : "pagado"}</Label>
              <Input type="number" step="0.01" min="0" value={costAmount} onChange={(e) => setCostAmount(e.target.value)} placeholder="0.00" />
            </div>
            <div className="space-y-2">
              <Label className="text-xs">Moneda del costo</Label>
              <Select value={costCurrency} onValueChange={(v) => setCostCurrency(v as "ARS" | "USD")}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="USD">USD</SelectItem>
                  <SelectItem value="ARS">ARS</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="asset-date" className="text-xs">Fecha</Label>
              <Input id="asset-date" type="date" value={openedAt} onChange={(e) => setOpenedAt(e.target.value)} />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="asset-notes">Notas</Label>
            <Textarea id="asset-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
          </div>

          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading} className="gap-2">
              {loading && <Loader2 className="h-4 w-4 animate-spin" />}
              Registrar activo
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
