"use client"

import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { cn } from "@/lib/utils"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { OwnerBadge } from "./owner-badge"
import { ASSET_TYPE_BADGE, ASSET_TYPE_LABELS, fmtArs, fmtSignedUsd, fmtUsd, pnl, pnlColor } from "./constants"
import type { AssetView } from "@/lib/types"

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
