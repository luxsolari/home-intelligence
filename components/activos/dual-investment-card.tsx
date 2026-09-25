"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { MoreHorizontal, Loader2, Pencil, Ban, CheckCircle2, Trash2, RefreshCw } from "lucide-react"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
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
} from "@/components/ui/alert-dialog"
import { useToast } from "@/hooks/use-toast"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { cancelDualInvestment, deleteDualInvestment, updateDualInvestment } from "@/lib/actions/investments"
import { OwnerBadge } from "./owner-badge"
import { DualInvestmentSettleDialog } from "./dual-investment-settle-dialog"
import { fmtArs, fmtSignedUsd, fmtUsd, pnl, pnlColor, toArs, toUsd, todayDateOnly } from "./constants"
import type { AssetView, DualInvestment, DualInvestmentView } from "@/lib/types"

const DIRECTION_LABELS: Record<string, string> = {
  sell_high: "Sell High",
  buy_low: "Buy Low",
}

function sourceLabel(di: DualInvestment) {
  return di.source_asset?.ticker || di.source_asset?.name || "Activo"
}

interface DualInvestmentCardProps {
  dualInvestment: DualInvestmentView
  heldAssets: AssetView[] // posiciones cripto abiertas en la misma cartera, para el diálogo de liquidación
  isViewer: boolean
  canMutate: boolean
  rate: number
}

export function DualInvestmentCard({ dualInvestment: di, heldAssets, isViewer, canMutate, rate }: DualInvestmentCardProps) {
  const router = useRouter()
  const { toast } = useToast()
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
  const hasCost = Number(di.principal_cost_basis_ars) + Number(di.principal_cost_basis_usd) > 0
  const overdue = di.settlement_date < todayDateOnly()

  async function handleCancel() {
    setBusy(true)
    try {
      const result = await cancelDualInvestment(di.id)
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

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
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
        <span className="privacy-sensitive font-mono font-semibold">{fmtUsd(valueUsd)}</span>
        <span className="privacy-sensitive font-mono text-xs text-muted-foreground">{fmtArs(valueArs)}</span>
        {hasCost && (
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

/** Fila de solo lectura para contratos liquidados/cancelados, con detalle expandible y eliminación. */
export function DualInvestmentClosedRow({ dualInvestment: di, canMutate, canDeleteDirectly }: DualInvestmentClosedRowProps) {
  const router = useRouter()
  const { toast } = useToast()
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
