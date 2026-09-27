"use client"

import { useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Loader2, Plus, Search } from "lucide-react"
import { OwnerBadge, Badge } from "@/components/ui/display"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { Button, Input, Label, Textarea } from "@/components/ui/form-basics"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/collections"
import { createAsset } from "@/features/investments/actions/positions"
import { PATRIMONIO_ACCOUNT_ID } from "@/lib/constants"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { toast } from "@/lib/toast"
import type { Account, AssetType, AssetView, Category } from "@/lib/types"
import { cn } from "@/lib/utils"
import { AssetActions } from "./asset-actions"
import {
  ASSET_TYPE_BADGE,
  ASSET_TYPE_LABELS,
  ASSET_TYPE_ORDER,
  fmtArs,
  fmtSignedUsd,
  fmtUsd,
  pnl,
  pnlColor,
  toUsd,
  todayDateOnly,
} from "./constants"

interface AssetFormProps {
  accounts: Account[] // carteras de inversión
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  defaultAccountId?: string
  trigger?: ReactNode
}

type CoinResult = { id: string; symbol: string; name: string }

export function AssetForm({ accounts, investmentCashByAccount, defaultAccountId, trigger }: AssetFormProps) {
  const router = useRouter()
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

interface AssetDetailModalProps {
  asset: AssetView | null
  rate: number
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AssetDetailModal({ asset, rate, open, onOpenChange }: AssetDetailModalProps) {
  if (!asset) return null
  const u = pnl(asset.current_value_ars, asset.current_value_usd, Number(asset.cost_basis_ars), Number(asset.cost_basis_usd), rate)
  const hasCost = Number(asset.cost_basis_ars) + Number(asset.cost_basis_usd) > 0

  const row = (label: string, value: string) => (
    <div className="flex justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="privacy-sensitive font-mono">{value}</span>
    </div>
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-privacy-scope max-w-lg" overlayClassName="bg-black/45 backdrop-blur-sm">
        <DialogHeader>
          <DialogTitle className="privacy-sensitive font-display text-lg">{asset.name}</DialogTitle>
          <DialogDescription>Detalle de posición, valuación, costo base y rendimiento del activo.</DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <Badge className={cn("text-xs", ASSET_TYPE_BADGE[asset.type])}>{ASSET_TYPE_LABELS[asset.type]}</Badge>
            {asset.ticker && <Badge variant="outline" className="text-xs font-mono">{asset.ticker}</Badge>}
            {asset.status === "closed" && <Badge variant="secondary" className="text-xs">Cerrada</Badge>}
            <OwnerBadge creator={asset.creator} />
          </div>

          <div className="border-t pt-4 space-y-1 text-sm">
            {asset.quantity != null && row("Cantidad", String(asset.quantity))}
            {row("Valor actual USD", fmtUsd(asset.current_value_usd))}
            {asset.current_value_ars > 0 && row("Valor actual ARS", fmtArs(asset.current_value_ars))}
          </div>

          <div className="border-t pt-4 space-y-1 text-sm">
            <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Costo base</p>
            {row("USD", fmtUsd(Number(asset.cost_basis_usd)))}
            {row("ARS", fmtArs(Number(asset.cost_basis_ars)))}
            {hasCost && asset.status === "open" && (
              <div className="flex justify-between pt-1">
                <span className="text-muted-foreground">P&L no realizada</span>
                <span className={cn("privacy-sensitive font-mono", pnlColor(u.abs))}>
                  {fmtSignedUsd(u.abs)} ({u.pct >= 0 ? "+" : ""}{u.pct.toFixed(1)}%)
                </span>
              </div>
            )}
          </div>

          {asset.cedear_ratio != null && (
            <div className="border-t pt-4 text-sm">{row("Ratio CEDEAR", String(asset.cedear_ratio))}</div>
          )}

          <div className="border-t pt-4 space-y-1 text-sm">
            {row("Apertura", formatDateOnlyCompactAR(asset.opened_at))}
            {asset.closed_at && row("Cierre", formatDateOnlyCompactAR(asset.closed_at))}
          </div>

          {asset.notes && (
            <div className="border-t pt-4">
              <p className="mb-1 text-xs uppercase tracking-wide text-muted-foreground">Notas</p>
              <p className="privacy-sensitive text-sm text-muted-foreground">{asset.notes}</p>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

interface AssetsListProps {
  assets: AssetView[]
  accountNames: Record<string, string>
  investmentAccounts: Account[]
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  currentUserId: string | null
  rate: number
  isAdmin: boolean
  isViewer: boolean
  canDeleteOwnedAssetsDirectly: boolean
  expenseCategories: Category[]
  incomeCategories: Category[]
  onSelect: (asset: AssetView) => void
}

export function AssetsList({
  assets,
  accountNames,
  investmentAccounts,
  investmentCashByAccount,
  currentUserId,
  rate,
  isAdmin,
  isViewer,
  canDeleteOwnedAssetsDirectly,
  expenseCategories,
  incomeCategories,
  onSelect,
}: AssetsListProps) {
  if (assets.length === 0) {
    return (
      <div className="border border-dashed p-8 text-center text-sm text-muted-foreground">
        No hay activos registrados todavía. Agregá tu primer activo con el botón “Nuevo Activo”.
      </div>
    )
  }

  const groups = new Map<string, AssetView[]>()
  for (const a of assets) {
    if (!groups.has(a.account_id)) groups.set(a.account_id, [])
    groups.get(a.account_id)!.push(a)
  }

  return (
    <div className="space-y-6">
      {[...groups.entries()].map(([accountId, items]) => {
        const subtotalUsd = items.reduce((s, a) => s + toUsd(a.current_value_ars, a.current_value_usd, rate), 0)
        return (
          <div key={accountId}>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-medium text-muted-foreground">
                {accountNames[accountId] ?? "Cartera"} ({items.length})
              </h4>
              <span className="privacy-sensitive font-mono text-xs text-muted-foreground">{fmtUsd(subtotalUsd)}</span>
            </div>
            <div className="overflow-x-auto border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Tipo</TableHead>
                    <TableHead>Nombre</TableHead>
                    <TableHead className="text-right">USD</TableHead>
                    <TableHead className="hidden text-right sm:table-cell">ARS</TableHead>
                    <TableHead className="w-10" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.map((asset) => {
                    const valueArs = asset.current_value_ars > 0 ? asset.current_value_ars : asset.current_value_usd * rate
                    return (
                      <TableRow
                        key={asset.id}
                        className="cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        role="button"
                        tabIndex={0}
                        onClick={() => onSelect(asset)}
                        onKeyDown={(event) => {
                          // React events bubble through portals; keep dialog keys out of the row.
                          if (event.target !== event.currentTarget) return
                          if (event.key === "Enter" || event.key === " ") {
                            event.preventDefault()
                            onSelect(asset)
                          }
                        }}
                      >
                        <TableCell>
                          <Badge className={cn("text-[10px]", ASSET_TYPE_BADGE[asset.type])}>{ASSET_TYPE_LABELS[asset.type]}</Badge>
                        </TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <span className="privacy-sensitive font-medium">{asset.name}</span>
                            <OwnerBadge creator={asset.creator} className="hidden md:inline-flex" />
                          </div>
                          {asset.quantity != null && asset.ticker && (
                            <div className="privacy-sensitive font-mono text-xs text-muted-foreground">{asset.quantity} {asset.ticker}</div>
                          )}
                        </TableCell>
                        <TableCell className="privacy-sensitive text-right font-mono">{fmtUsd(asset.current_value_usd || toUsd(asset.current_value_ars, 0, rate))}</TableCell>
                        <TableCell className="privacy-sensitive hidden text-right font-mono sm:table-cell">{fmtArs(valueArs)}</TableCell>
                        <TableCell
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <AssetActions
                            asset={asset}
                            isViewer={isViewer}
                            canMutate={isAdmin || (currentUserId != null && asset.created_by === currentUserId)}
                            canDeleteDirectly={isAdmin || (
                              canDeleteOwnedAssetsDirectly
                              && currentUserId != null
                              && asset.created_by === currentUserId
                            )}
                            investmentAccounts={investmentAccounts}
                            accountCash={investmentCashByAccount[asset.account_id]}
                            expenseCategories={expenseCategories}
                            incomeCategories={incomeCategories}
                          />
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          </div>
        )
      })}
    </div>
  )
}
