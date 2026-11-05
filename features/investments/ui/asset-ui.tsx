"use client"

import { useInvestmentRequest } from "./operation-request"


import { useRef, useState, type ReactNode } from "react"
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
import { Checkbox, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/collections"

import { PATRIMONIO_ACCOUNT_ID } from "@/lib/constants"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { toast } from "@/lib/toast"
import type { Account, AssetType, AssetView, Category, InvestmentRates } from "@/lib/types"
import { cn } from "@/lib/utils"
import { OperationPreview, OperationRateSelect, TrackedCryptoSelect, AssetMovementFields, useAssetMovementDraft, useInvestmentQuote } from "./operation-preview"
import { OperationAdjustments, useOperationAdjustments } from "./operation-adjustments"
import { AssetActions, AssetOperationDialog, type AssetOperation } from "./asset-actions"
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
  type RateKey,
} from "./constants"

interface AssetFormProps {
  assets?: AssetView[]
  accounts: Account[] // investment portfolios
  investmentCashByAccount: Record<string, { ars: number; usd: number }>
  defaultAccountId?: string
  rates: InvestmentRates
  trigger?: ReactNode
}

type CoinResult = { id: string; symbol: string; name: string }

export function AssetForm({ assets = [], accounts, investmentCashByAccount, defaultAccountId, rates, trigger }: AssetFormProps) {
  const router = useRouter()
  const submit = useInvestmentRequest()
  const [operationRateKey, setOperationRateKey] = useState<RateKey>("crypto")
  const rate = rates[operationRateKey]
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)

  const [accountId, setAccountId] = useState(defaultAccountId ?? accounts[0]?.id ?? PATRIMONIO_ACCOUNT_ID)
  const [type, setType] = useState<AssetType>("crypto")

  // Offer Patrimonio for assets without a platform account.
  const accountOptions = [
    ...accounts.map((a) => ({ id: a.id, name: a.name })),
    ...(accounts.some((a) => a.id === PATRIMONIO_ACCOUNT_ID)
      ? []
      : [{ id: PATRIMONIO_ACCOUNT_ID, name: "Patrimonio (sin plataforma)" }]),
  ]
  const [name, setName] = useState("")
  const [ticker, setTicker] = useState("")
  const [coin, setCoin] = useState<CoinResult | null>(null)

  const [unitPriceCurrency, setUnitPriceCurrency] = useState<"ARS" | "USD">("ARS")
  const [unitPrice, setUnitPrice] = useState("")
  const [statedArs, setStatedArs] = useState("")
  const [statedUsd, setStatedUsd] = useState("")
  const [cedearRatio, setCedearRatio] = useState("")
  const initialCash = investmentCashByAccount[defaultAccountId ?? accounts[0]?.id ?? PATRIMONIO_ACCOUNT_ID]
  const defaultFunding = initialCash && (initialCash.ars > 0 || initialCash.usd > 0) ? "cash" : "external"
  const [funding, setFunding] = useState<"cash" | "external">(defaultFunding)
  const [costKnown, setCostKnown] = useState(defaultFunding === "cash")
  const [openedAt, setOpenedAt] = useState(todayDateOnly())
  const [notes, setNotes] = useState("")

  // Crypto search.
  const [query, setQuery] = useState("")
  const [results, setResults] = useState<CoinResult[]>([])
  const [searching, setSearching] = useState(false)

  const isStated = type === "real_estate" || type === "hard_asset"
  const selectedCash = investmentCashByAccount[accountId]
  const { quote, isLoading: quoteLoading } = useInvestmentQuote({ type, name, ticker: ticker || null, coin_id: coin?.id ?? null, current_unit_price_ars: unitPriceCurrency === "ARS" ? Number(unitPrice) || null : null, current_unit_price_usd: unitPriceCurrency === "USD" ? Number(unitPrice) || null : null }, open && !isStated)
  const cost = useAssetMovementDraft(isStated || funding === "external" || openedAt !== todayDateOnly() ? null : quote, rate, { currency: "USD" })
  const { quantity, amount: costAmount, currency: costCurrency } = cost
  const availableCash = selectedCash == null ? null : costCurrency === "ARS" ? selectedCash.ars : selectedCash.usd
  const adjustments = useOperationAdjustments({ accountId, assets, accounts, cash: selectedCash, rate,
    acquisition: true, acquisitionCoinId: coin?.id, receivedQuantity: Number(quantity) || 0, historical: openedAt !== todayDateOnly(),
    cashDelta: { ars: funding === "cash" && costCurrency === "ARS" ? -(Number(costAmount) || 0) : 0, usd: funding === "cash" && costCurrency === "USD" ? -(Number(costAmount) || 0) : 0 } })
  const overBudget = !isStated && funding === "cash" && availableCash != null && Number(costAmount) > availableCash + 1e-6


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
    cost.reset()
    setCoin(c)
    setTicker(c.symbol)
    if (!name.trim() || name === `${coin?.symbol} en spot`) setName(`${c.symbol} en spot`)
    setResults([])
    setQuery("")
  }

  function reset() {
    setName(""); setTicker(""); setCoin(null); cost.reset(); adjustments.reset()
    setUnitPrice(""); setStatedArs(""); setStatedUsd(""); setCedearRatio(""); setNotes("")
    setQuery(""); setResults([])
    setType("crypto"); setOperationRateKey("crypto"); setFunding(defaultFunding); setCostKnown(defaultFunding === "cash"); setUnitPriceCurrency("ARS")
    setOpenedAt(todayDateOnly()); setAccountId(defaultAccountId ?? accounts[0]?.id ?? PATRIMONIO_ACCOUNT_ID)
  }

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    if (funding === "cash" && !isStated && (adjustments.invalid || adjustments.overBudget)) { toast({ title: "Revisá las comisiones y los saldos", variant: "destructive" }); return }
    if (!accountId) {
      toast({ title: "Elegí una cartera", variant: "destructive" })
      return
    }
    setLoading(true)
    try {
      const result = await submit("createAsset", {
        accountId,
        type,
        name: name.trim(),
        ticker: ticker.trim() || null,
        coinId: coin?.id ?? null,
        coinSymbol: coin?.symbol ?? null,
        coinName: coin?.name ?? null,
        quantity: isStated ? null : Number.parseFloat(quantity) || null,
        costCurrency,
        costAmount: costKnown ? Number.parseFloat(costAmount) || 0 : 0,
        costBasisKnown: costKnown,
        currentUnitPriceArs: unitPriceCurrency === "ARS" && unitPrice ? Number.parseFloat(unitPrice) : null,
        currentUnitPriceUsd: unitPriceCurrency === "USD" && unitPrice ? Number.parseFloat(unitPrice) : null,
        statedValueArs: statedArs ? Number.parseFloat(statedArs) : null,
        statedValueUsd: statedUsd ? Number.parseFloat(statedUsd) : null,
        cedearRatio: cedearRatio ? Number.parseFloat(cedearRatio) : null,
        notes: notes.trim() || null,
        openedAt,
        funding: isStated ? "external" : funding,
        extras: !isStated && funding === "cash" ? adjustments.toInput() : undefined,
      })

      if (!result.success) {
        if (result.conflict) router.refresh()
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
    <Dialog warnOnUnsavedChanges onDiscard={reset} open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ?? (
          <Button size="sm" className="gap-2">
            <Plus className="h-4 w-4" /> Nuevo Activo
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="app-privacy-scope max-h-[90vh] sm:max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display">Nuevo activo</DialogTitle>
          <DialogDescription>Agregá una compra o una tenencia que ya tenías. La cotización muestra cuánto vale hoy.</DialogDescription>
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
                  setOperationRateKey(t === "crypto" ? "crypto" : "oficial")
                  cost.reset()
                  setCoin(null)
                  setTicker("")
                  setUnitPrice("")
                  if (isStated && t !== "real_estate" && t !== "hard_asset") setAccountId(defaultAccountId ?? accounts.find((account) => account.id !== PATRIMONIO_ACCOUNT_ID)?.id ?? PATRIMONIO_ACCOUNT_ID)
                  // Real estate and physical assets use Patrimonio.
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
              <TrackedCryptoSelect enabled={open && type === "crypto"} selected={coin?.id} onSelect={pickCoin} />
              <Label className="text-xs">Buscar otra cripto</Label>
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

          {!isStated && type !== "crypto" && (
            <div className="space-y-2">
              <Label htmlFor="asset-ticker">Ticker</Label>
              <Input id="asset-ticker" value={ticker} onChange={(e) => setTicker(e.target.value)} maxLength={30} placeholder="AAPL" />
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
              <Label htmlFor="asset-funding">¿Cómo incorporás este activo?</Label>
              <Select value={funding} onValueChange={(v) => { if (v === "cash" && !costKnown) cost.useAutomaticValues(); else cost.keepActualValues(); setFunding(v as "cash" | "external"); setCostKnown(v === "cash"); adjustments.reset() }}>
                <SelectTrigger id="asset-funding"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cash">Registrar una compra con efectivo de la cartera</SelectItem>
                  <SelectItem value="external">Ya lo tenía (no descuenta efectivo)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {(funding === "external" || isStated) && <div className="space-y-2">
            <div className="flex items-center gap-2"><Checkbox id="asset-cost-unknown" checked={!costKnown} onCheckedChange={(checked) => { cost.keepActualValues(); setCostKnown(checked !== true) }} /><Label htmlFor="asset-cost-unknown">No sé cuánto pagué</Label></div>
            <p className="text-xs text-muted-foreground">{costKnown ? "Ingresá el total que pagaste por las unidades que incorporás. La cotización de hoy no reconstruye una compra anterior." : "Guardamos la cantidad y mostramos su valor actual cuando hay cotización. El costo y la ganancia o pérdida quedan como desconocidos; no los tomamos como cero."}</p>
          </div>}
          <AssetMovementFields quote={quote} draft={cost} quoteLoading={quoteLoading} ticker={ticker} amountLabel="Cuánto pagaste" quantityLabel="Cantidad" quantityFirst={!isStated} showAmount={costKnown} showQuantity={!isStated} historical={isStated || funding === "external" || openedAt !== todayDateOnly()} />
          {costKnown && funding === "cash" && <p className="text-xs text-muted-foreground">{openedAt === todayDateOnly() ? "El importe se calcula al ingresar la cantidad si hay cotización. Ajustalo a lo que realmente pagaste, sin incluir las comisiones que cargás abajo." : "Ingresá el importe real de esa compra, sin incluir las comisiones que cargás abajo. La cotización de hoy no reconstruye un pago anterior."}</p>}
          {!isStated && <>
            {funding === "cash" && openedAt === todayDateOnly() && quote && quote.currency !== costCurrency && <OperationRateSelect rates={rates} value={operationRateKey} onChange={setOperationRateKey} />}
            <p className="privacy-sensitive text-xs">Se agregan {Math.max(0, (Number(quantity) || 0) - adjustments.receivedFees)} {ticker || "unidades"} a la cartera.</p>
            <OperationPreview cash={availableCash} cashDelta={funding === "cash" ? -(Number(costAmount) || 0) - (costCurrency === "ARS" ? adjustments.cashFees.ars : adjustments.cashFees.usd) : 0} currency={costCurrency} />
            {overBudget && <p className="text-xs text-destructive">Supera el efectivo disponible en la cartera.</p>}
          </>}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2">
              <Label htmlFor="asset-date" className="text-xs">Fecha</Label>
              <Input id="asset-date" type="date" value={openedAt} onChange={(e) => { cost.keepActualValues(); adjustments.keepActualValues(); setOpenedAt(e.target.value) }} />
            </div>
          </div>

          {!isStated && funding === "cash" && <OperationAdjustments draft={adjustments} />}
          <div className="space-y-2">
            <Label htmlFor="asset-notes">Notas</Label>
            <Textarea id="asset-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={2000} />
          </div>

          <DialogFooter>
            <Button pending={loading} type="submit" disabled={loading || overBudget || quoteLoading || funding === "cash" && (adjustments.invalid || adjustments.overBudget)} className="gap-2">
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
      <DialogContent className="app-privacy-scope sm:max-w-lg" overlayClassName="bg-black/45 backdrop-blur-sm">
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
            {asset.price_unavailable ? row("Valor actual", asset.type === "real_estate" || asset.type === "hard_asset" ? "Sin valuación" : "Sin cotización") : <>
              {row("Valor actual USD", fmtUsd(asset.current_value_usd))}
              {asset.current_value_ars > 0 && row("Valor actual ARS", fmtArs(asset.current_value_ars))}
            </>}
          </div>

          <div className="border-t pt-4 space-y-1 text-sm">
            <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Costo base</p>
            {asset.cost_basis_known === false ? <p>Costo de adquisición desconocido. No calculamos ganancia o pérdida.</p> : <>
              {row("USD", fmtUsd(Number(asset.cost_basis_usd)))}
              {row("ARS", fmtArs(Number(asset.cost_basis_ars)))}
            </>}
            {hasCost && asset.cost_basis_known !== false && !asset.price_unavailable && asset.status === "open" && (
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
  rates: InvestmentRates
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
  rates,
  isAdmin,
  isViewer,
  canDeleteOwnedAssetsDirectly,
  expenseCategories,
  incomeCategories,
  onSelect,
}: AssetsListProps) {
  const nextOperationId = useRef(0)
  const [activeOperation, setActiveOperation] = useState<{
    asset: AssetView; operation: AssetOperation; actorId: string | null; requestId: number; initialVersion: number; initialUpdatedAt: string
  } | null>(null)
  const currentSource = activeOperation ? assets.find((asset) => asset.id === activeOperation.asset.id) : undefined
  // Retain the last available source when a refresh removes its row.
  if (activeOperation && activeOperation.actorId !== currentUserId) {
    setActiveOperation(null)
  } else if (activeOperation && currentSource?.status === "open" && currentSource !== activeOperation.asset) {
    setActiveOperation({ ...activeOperation, asset: currentSource })
  }
  const source = currentSource?.status === "open" ? currentSource : activeOperation?.asset
  const canMutateSource = source != null && (isAdmin || currentUserId === source.created_by)
  const unavailableReason = !currentSource || currentSource.status !== "open"
    ? "Esta posición se cerró o ya no está disponible en la vista actual."
    : isViewer || activeOperation?.operation !== "delete" && !canMutateSource
      ? "Ya no tenés permiso para registrar esta operación."
      : activeOperation?.operation !== "delete" && !investmentAccounts.some((account) => account.id === currentSource.account_id && account.is_active)
        ? "La cartera ya no está disponible para registrar operaciones."
        : undefined

  const groups = new Map<string, AssetView[]>()
  for (const a of assets) {
    if (!groups.has(a.account_id)) groups.set(a.account_id, [])
    groups.get(a.account_id)!.push(a)
  }

  return (
    <div className="space-y-6">
      {assets.length === 0 && <div className="border border-dashed p-8 text-center text-sm text-muted-foreground">No hay posiciones abiertas en esta vista.</div>}
      {activeOperation && source && <AssetOperationDialog
        key={activeOperation.requestId}
        asset={source}
        operation={activeOperation.operation}
        unavailableReason={unavailableReason}
        sourceChanged={Boolean(currentSource && (currentSource.position_version !== activeOperation.initialVersion || currentSource.updated_at !== activeOperation.initialUpdatedAt))}
        onDismiss={() => setActiveOperation((current) => current?.requestId === activeOperation.requestId ? null : current)}
        canDeleteDirectly={isAdmin || (canDeleteOwnedAssetsDirectly && currentUserId != null && source.created_by === currentUserId)}
        investmentAccounts={investmentAccounts}
        currentUserId={currentUserId}
        feeAssets={assets}
        accountCash={investmentCashByAccount[source.account_id]}
        rates={rates}
        expenseCategories={expenseCategories}
        incomeCategories={incomeCategories}
      />}
      {[...groups.entries()].map(([accountId, items]) => {
        const subtotalUsd = items.reduce((s, a) => s + toUsd(a.current_value_ars, a.current_value_usd, rate), 0)
        return (
          <div key={accountId}>
            <div className="mb-2 flex items-center justify-between">
              <h4 className="text-sm font-medium text-muted-foreground">
                {accountNames[accountId] ?? "Cartera"} ({items.length})
              </h4>
              <span className="privacy-sensitive font-mono text-xs text-muted-foreground">{items.some((asset) => asset.price_unavailable) ? "Parcial: " : ""}{fmtUsd(subtotalUsd)}</span>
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
                          {asset.cost_basis_known === false && <p className="text-xs text-muted-foreground">Costo de adquisición desconocido</p>}
                        </TableCell>
                        <TableCell className="privacy-sensitive text-right font-mono">{asset.price_unavailable ? asset.type === "real_estate" || asset.type === "hard_asset" ? "Sin valuación" : "Sin cotización" : fmtUsd(asset.current_value_usd || toUsd(asset.current_value_ars, 0, rate))}</TableCell>
                        <TableCell className="privacy-sensitive hidden text-right font-mono sm:table-cell">{asset.price_unavailable ? "—" : fmtArs(valueArs)}</TableCell>
                        <TableCell
                          onClick={(e) => e.stopPropagation()}
                          onKeyDown={(e) => e.stopPropagation()}
                        >
                          <AssetActions
                            asset={asset}
                            onAction={(operation) => {
                              nextOperationId.current += 1
                              setActiveOperation({ asset, operation, actorId: currentUserId, requestId: nextOperationId.current, initialVersion: asset.position_version, initialUpdatedAt: asset.updated_at })
                            }}
                            isViewer={isViewer}
                            canMutate={(isAdmin || (currentUserId != null && asset.created_by === currentUserId)) && investmentAccounts.some((account) => account.id === asset.account_id && account.is_active)}
                            canDeleteDirectly={isAdmin || (
                              canDeleteOwnedAssetsDirectly
                              && currentUserId != null
                              && asset.created_by === currentUserId
                            )}
                            investmentAccounts={investmentAccounts}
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
