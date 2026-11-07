"use client"

import { useInvestmentRequest } from "./operation-request"

import { useMemo, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { Ban, CheckCircle2, Landmark, Loader2, MoreHorizontal, Pencil, RefreshCw, Search, Trash2 } from "lucide-react"
import { OwnerBadge, Badge, Card } from "@/components/ui/display"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
  Dialog,
  useDialogState,
  type DialogControlProps,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/floating"
import { Button, Input, Label, Textarea } from "@/components/ui/form-basics"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Switch } from "@/components/ui/selections"
import { deleteDualInvestment, updateDualInvestment } from "@/features/investments/actions/positions"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { OperationPreview, TrackedCryptoSelect } from "./operation-preview"
import { toast } from "@/lib/toast"
import type { Account, AssetView, DualInvestment, DualInvestmentDirection, DualInvestmentView } from "@/lib/types"
import { fmtArs, fmtSignedUsd, fmtUsd, pnl, pnlColor, toArs, toUsd, todayDateOnly } from "./constants"

const DIRECTION_LABELS: Record<string, string> = {
  sell_high: "Sell High",
  buy_low: "Buy Low",
}

function sourceLabel(di: DualInvestment) {
  return di.source_asset?.ticker || di.source_asset?.name || "Activo"
}

interface DualInvestmentCardProps {
  dualInvestment: DualInvestmentView
  heldAssets: AssetView[] // open crypto positions in this portfolio for settlement
  isViewer: boolean
  canMutate: boolean
  rate: number
}

export function DualInvestmentCard({ dualInvestment: di, heldAssets, isViewer, canMutate, rate }: DualInvestmentCardProps) {
  const router = useRouter()
  const submit = useInvestmentRequest()
  const [settleOpen, setSettleOpen] = useState(false)
  const [editOpen, setEditOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const [editStrike, setEditStrike] = useState(String(di.strike_price))
  const [editApy, setEditApy] = useState(String(di.apy))
  const [editSettlementDate, setEditSettlementDate] = useState(di.settlement_date)
  const [editNotes, setEditNotes] = useState(di.notes ?? "")

  const valueUsd = toUsd(di.current_value_ars, di.current_value_usd, rate)
  const valueArs = toArs(di.current_value_ars, di.current_value_usd, rate)
  const u = pnl(di.current_value_ars, di.current_value_usd, di.principal_cost_basis_ars, di.principal_cost_basis_usd, rate)
  const hasCost = di.cost_basis_known !== false && Number(di.principal_cost_basis_ars) + Number(di.principal_cost_basis_usd) > 0
  const overdue = di.settlement_date < todayDateOnly()

  async function handleCancel() {
    setBusy(true)
    try {
      const result = await submit("cancelDualInvestment", di.id)
      if (!result.success) { toast({ title: "Error", description: result.error, variant: "destructive" }); return }
      router.refresh()
      toast({ title: "Inversión dual cancelada" })
    } finally { setBusy(false) }
  }

  async function handleEdit(e: React.FormEvent) {
    e.preventDefault()
    setBusy(true)
    try {
      const result = await updateDualInvestment({
        dualInvestmentId: di.id,
        strikePrice: Number.parseFloat(editStrike) || undefined,
        apy: Number.parseFloat(editApy) || undefined,
        settlementDate: editSettlementDate || undefined,
        notes: editNotes.trim() || null,
      })
      if (!result.success) { toast({ title: "Error", description: result.error, variant: "destructive" }); return }
      setEditOpen(false); router.refresh(); toast({ title: "Inversión dual actualizada" })
    } finally { setBusy(false) }
  }

  if (isViewer) {
    return <DualInvestmentSummary di={di} valueUsd={valueUsd} valueArs={valueArs} u={u} hasCost={hasCost} overdue={overdue} />
  }

  return (
    <Card className="p-4">
      <div className="flex items-start justify-between gap-2">
        <DualInvestmentSummary di={di} valueUsd={valueUsd} valueArs={valueArs} u={u} hasCost={hasCost} overdue={overdue} />
        {canMutate && (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" aria-label="Acciones de la inversión dual"><MoreHorizontal className="h-4 w-4" /></Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => setSettleOpen(true)}><CheckCircle2 className="mr-2 h-4 w-4" /> Liquidar</DropdownMenuItem>
              <DropdownMenuItem onSelect={() => setEditOpen(true)}><Pencil className="mr-2 h-4 w-4" /> Editar</DropdownMenuItem>
              <DropdownMenuSeparator />
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <DropdownMenuItem className="text-destructive focus:text-destructive" onSelect={(e) => e.preventDefault()}>
                    <Ban className="mr-2 h-4 w-4" /> Cancelar
                  </DropdownMenuItem>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>¿Cancelar inversión dual?</AlertDialogTitle>
                    <AlertDialogDescription>
                      Se restituye la cantidad bloqueada a {sourceLabel(di)}. Esta acción no se puede deshacer.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Volver</AlertDialogCancel>
                    <AlertDialogAction onClick={handleCancel} disabled={busy} className="gap-2 bg-destructive text-destructive-foreground hover:bg-destructive/90">
                      {busy && <Loader2 className="h-4 w-4 animate-spin" />} Cancelar contrato
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
      </div>

      <DualInvestmentSettleDialog dualInvestment={di} heldAssets={heldAssets} open={settleOpen} onOpenChange={setSettleOpen} />

      <Dialog warnOnUnsavedChanges onDiscard={() => {
        setEditStrike(String(di.strike_price)); setEditApy(String(di.apy)); setEditSettlementDate(di.settlement_date); setEditNotes(di.notes ?? "")
      }} open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-display">Editar inversión dual</DialogTitle></DialogHeader>
          <form onSubmit={handleEdit} className="space-y-4">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2"><Label className="text-xs">Strike (USD)</Label><Input type="number" step="0.00000001" min="0" value={editStrike} onChange={(e) => setEditStrike(e.target.value)} /></div>
              <div className="space-y-2"><Label className="text-xs">APY (%)</Label><Input type="number" step="0.01" min="0" value={editApy} onChange={(e) => setEditApy(e.target.value)} /></div>
            </div>
            <div className="space-y-2"><Label className="text-xs">Fecha de liquidación</Label><Input type="date" value={editSettlementDate} onChange={(e) => setEditSettlementDate(e.target.value)} /></div>
            <div className="space-y-2"><Label className="text-xs">Notas</Label><Input value={editNotes} onChange={(e) => setEditNotes(e.target.value)} maxLength={2000} /></div>
            <DialogFooter><Button pending={busy} type="submit" disabled={busy} className="gap-2">{busy && <Loader2 className="h-4 w-4 animate-spin" />} Guardar</Button></DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </Card>
  )
}

function DualInvestmentSummary({
  di, valueUsd, valueArs, u, hasCost, overdue,
}: {
  di: DualInvestmentView
  valueUsd: number
  valueArs: number
  u: { abs: number; pct: number }
  hasCost: boolean
  overdue: boolean
}) {
  return (
    <div className="min-w-0 flex-1 space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Badge variant="outline" className="text-[10px] font-mono">{DIRECTION_LABELS[di.direction]}</Badge>
        <span className="privacy-sensitive truncate font-medium">{sourceLabel(di)}</span>
        {di.rolled_from_id && (
          <Badge variant="secondary" className="gap-1 text-[9px]"><RefreshCw className="h-2.5 w-2.5" /> renovación automática</Badge>
        )}
        {overdue && <Badge variant="destructive" className="text-[9px]">vencida, pendiente de liquidar</Badge>}
        <OwnerBadge creator={di.creator} />
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span>Strike: <span className="privacy-sensitive font-mono text-foreground">{fmtUsd(Number(di.strike_price))}</span></span>
        <span>APY: <span className="font-mono text-foreground">{Number(di.apy).toFixed(2)}%</span></span>
        <span>Suscripción: {formatDateOnlyCompactAR(di.subscribed_at)}</span>
        <span>Liquidación: {formatDateOnlyCompactAR(di.settlement_date)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t pt-2 text-sm">
        <span className="privacy-sensitive font-mono font-semibold">{di.price_unavailable ? "Sin cotización" : fmtUsd(valueUsd)}</span>
        {!di.price_unavailable && <span className="privacy-sensitive font-mono text-xs text-muted-foreground">{fmtArs(valueArs)}</span>}
        {!di.price_unavailable && hasCost && (
          <span className={`privacy-sensitive font-mono text-xs ${pnlColor(u.abs)}`}>
            P&L no realizada (estimado): {fmtSignedUsd(u.abs)} ({u.pct >= 0 ? "+" : ""}{u.pct.toFixed(1)}%)
          </span>
        )}
      </div>
    </div>
  )
}

interface DualInvestmentClosedRowProps {
  dualInvestment: DualInvestment
  canMutate: boolean
  canDeleteDirectly: boolean
}

/** Read-only settled/cancelled contract row with detail and deletion controls. */
export function DualInvestmentClosedRow({ dualInvestment: di, canMutate, canDeleteDirectly }: DualInvestmentClosedRowProps) {
  const router = useRouter()
  const [detailOpen, setDetailOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const settledLabel = di.settled_asset?.ticker || di.settled_asset?.name

  async function handleDelete() {
    setBusy(true)
    try {
      const result = await deleteDualInvestment(di.id)
      if (result.success && result.pending) { toast({ title: "Solicitud enviada", description: "Pendiente de aprobación." }) }
      else if (result.success) { toast({ title: "Inversión dual eliminada" }) }
      else { toast({ title: "Error", description: result.error, variant: "destructive" }); return }
      router.refresh()
    } finally { setBusy(false) }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setDetailOpen(true)}
        className="flex w-full items-center justify-between gap-3 py-1.5 text-left text-sm hover:text-foreground"
      >
        <span className="flex min-w-0 items-center gap-2">
          <Badge variant="outline" className="shrink-0 text-[9px] font-mono">{DIRECTION_LABELS[di.direction]}</Badge>
          <span className="privacy-sensitive truncate">{sourceLabel(di)}</span>
          {di.status === "cancelled" ? (
            <Badge variant="secondary" className="shrink-0 text-[9px]">cancelada</Badge>
          ) : (
            <Badge variant="outline" className="shrink-0 text-[9px]">{di.exercised ? "ejecutada" : "no ejecutada"}</Badge>
          )}
        </span>
        <span className="shrink-0 text-xs text-muted-foreground">{di.settled_at ? formatDateOnlyCompactAR(di.settled_at) : ""}</span>
      </button>

      <Dialog open={detailOpen} onOpenChange={setDetailOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader><DialogTitle className="font-display">{sourceLabel(di)}</DialogTitle></DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="flex justify-between"><span className="text-muted-foreground">Dirección</span><span>{DIRECTION_LABELS[di.direction]}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Estado</span><span>{di.status === "cancelled" ? "Cancelada" : di.exercised ? "Ejecutada" : "No ejecutada"}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">Cantidad bloqueada</span><span className="privacy-sensitive font-mono">{di.principal_quantity}</span></div>
            {di.status === "settled" && (
              <>
                <div className="flex justify-between"><span className="text-muted-foreground">Cantidad liquidada</span><span className="privacy-sensitive font-mono">{di.settled_quantity} {settledLabel}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Fecha de liquidación</span><span>{di.settled_at ? formatDateOnlyCompactAR(di.settled_at) : "—"}</span></div>
              </>
            )}
            <div className="flex justify-between"><span className="text-muted-foreground">Strike</span><span className="privacy-sensitive font-mono">{fmtUsd(Number(di.strike_price))}</span></div>
            {di.rolled_from_id && <p className="text-xs text-muted-foreground">Renovada automáticamente desde un ciclo anterior.</p>}
            {di.notes && <p className="border-t pt-2 text-xs text-muted-foreground">{di.notes}</p>}
          </div>
          {canMutate && (
            <DialogFooter>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="ghost" size="sm" className="gap-2 text-destructive hover:text-destructive">
                    <Trash2 className="h-4 w-4" /> {canDeleteDirectly ? "Eliminar" : "Solicitar eliminación"}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{canDeleteDirectly ? "¿Eliminar registro?" : "¿Solicitar eliminación?"}</AlertDialogTitle>
                    <AlertDialogDescription>
                      {canDeleteDirectly ? "Se eliminará este contrato liquidado del historial." : "Se enviará una solicitud al administrador."}
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancelar</AlertDialogCancel>
                    <AlertDialogAction onClick={handleDelete} disabled={busy} className="gap-2 bg-destructive text-destructive-foreground hover:bg-destructive/90">
                      {busy && <Loader2 className="h-4 w-4 animate-spin" />} {canDeleteDirectly ? "Eliminar" : "Enviar solicitud"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </DialogFooter>
          )}
        </DialogContent>
      </Dialog>
    </>
  )
}

// Open a contract
interface DualInvestmentFormProps extends DialogControlProps {
  accounts: Account[] // active investment portfolios
  assets: AssetView[] // posiciones abiertas (se filtran a cripto con cantidad)
  defaultAccountId?: string
  trigger?: ReactNode
}

type CoinResult = { id: string; symbol: string; name: string }

export function DualInvestmentForm({ accounts, assets, defaultAccountId, trigger, open: controlledOpen, onOpenChange, onCloseAutoFocus }: DualInvestmentFormProps) {
  const router = useRouter()
  const submit = useInvestmentRequest()
  const [open, setOpen] = useDialogState({ open: controlledOpen, onOpenChange })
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
      const result = await submit("createDualInvestment", {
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
        if (result.conflict) router.refresh()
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
    <Dialog warnOnUnsavedChanges onDiscard={() => {
      setAccountId(defaultAccountId ?? accounts[0]?.id ?? ""); setSourceAssetId(""); setDirection("sell_high")
      setPrincipalQuantity(""); setStrikePrice(""); setApy(""); setSubscribedAt(todayDateOnly()); setSettlementDate(""); setNotes("")
      setCounterCoin(null); setCounterQuery(""); setCounterResults([])
    }} open={open} onOpenChange={setOpen}>
      {controlledOpen === undefined && <DialogTrigger asChild>
        {trigger ?? (
          <Button variant="outline" size="sm" className="gap-2">
            <Landmark className="h-4 w-4" /> Nueva inversión dual
          </Button>
        )}
      </DialogTrigger>}
      <DialogContent onCloseAutoFocus={onCloseAutoFocus} className="app-privacy-scope max-h-[90vh] sm:max-w-lg overflow-y-auto">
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
            <TrackedCryptoSelect enabled={open} selected={counterCoin?.id} onSelect={setCounterCoin} />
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

          {sourceAsset && <OperationPreview quantity={available} delta={-principalNum} ticker={sourceAsset.ticker} />}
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

// Settle a contract
interface DualInvestmentSettleDialogProps {
  dualInvestment: DualInvestmentView
  heldAssets: AssetView[] // open crypto positions in this portfolio
  open: boolean
  onOpenChange: (open: boolean) => void
}

// Keep the same pair: exercise returns to the source asset; otherwise
// the next cycle still points to the same counterasset.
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
  const submit = useInvestmentRequest()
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
      const result = await submit("settleDualInvestment", {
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
        if (result.conflict) router.refresh()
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
    <Dialog warnOnUnsavedChanges onDiscard={() => {
      setExercised(false); setSettledQuantity(""); setSettledAssetMode("existing"); setSettledAssetId(dualInvestment.source_asset_id)
      setNewAssetName(""); setNewCoin(null); setNewQuery(""); setNewResults([]); setSettledAt(todayDateOnly()); setNotes("")
      setAutoCompound(false); setNextStrike(""); setNextApy(""); setNextSettlementDate("")
    }} open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-privacy-scope max-h-[90vh] sm:max-w-lg overflow-y-auto">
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
