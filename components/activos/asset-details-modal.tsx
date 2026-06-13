"use client"

import type { CSSProperties } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { cn, getUserBadgeStyle, getAssetTypeBadgeStyle } from "@/lib/utils"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { useTimeFormat } from "@/components/providers/time-format-context"
import type { Asset } from "@/lib/types"

const TYPE_LABELS: Record<string, string> = {
  crypto: "Crypto",
  stocks: "Acciones",
  savings: "Ahorros",
  other: "Otro",
}

interface AssetDetailsModalProps {
  asset: Asset | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function AssetDetailsModal({ asset, open, onOpenChange }: AssetDetailsModalProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  if (!asset) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-privacy-scope max-w-lg" overlayClassName="bg-black/45 backdrop-blur-sm">
        <DialogHeader>
          <DialogTitle className="privacy-sensitive font-serif text-lg">{asset.name}</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          {/* Tipo + creador */}
          <div className="flex flex-wrap gap-2">
            {asset.asset_type && (
              <Badge className={cn("text-xs", getAssetTypeBadgeStyle(asset.asset_type))}>
                {TYPE_LABELS[asset.asset_type] ?? asset.asset_type}
              </Badge>
            )}
            {asset.creator && (
              <Badge
                variant="outline"
                className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                style={getUserBadgeStyle(asset.creator.avatar_color ?? undefined) as CSSProperties}
              >
                {asset.creator.full_name}
              </Badge>
            )}
          </div>

          {/* Montos */}
          <div className="border-t pt-4">
            <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Montos</p>
            <div className="space-y-1 text-sm">
              {asset.amount_usd > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">USD</span>
                  <span className="privacy-sensitive font-mono font-semibold">${asset.amount_usd.toFixed(2)}</span>
                </div>
              )}
              {asset.amount_ars > 0 && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">ARS</span>
                  <span className="privacy-sensitive font-mono font-semibold">${asset.amount_ars.toLocaleString("es-AR")}</span>
                </div>
              )}
              {asset.amount_usd === 0 && asset.amount_ars === 0 && (
                <p className="text-sm text-muted-foreground">Sin montos registrados</p>
              )}
            </div>
          </div>

          {/* Detalles */}
          {(asset.platform || asset.notes) && (
            <div className="border-t pt-4">
              <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Detalles</p>
              <div className="space-y-1 text-sm">
                {asset.platform && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Plataforma</span>
                    <span className="privacy-sensitive">{asset.platform}</span>
                  </div>
                )}
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Últ. actualización</span>
                  <span className="privacy-sensitive font-mono text-xs">
                    {formatDateTimeInTZ(asset.last_updated, timezone, { timeFormat })}
                  </span>
                </div>
              </div>
              {asset.notes && (
                <p className="privacy-sensitive mt-3 text-sm text-muted-foreground">{asset.notes}</p>
              )}
            </div>
          )}

          {/* Sistema */}
          <div className="border-t pt-4">
            <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">Información del Sistema</p>
            <div className="space-y-2 text-xs text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>Creado</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">
                    {formatDateTimeInTZ(asset.created_at, timezone, { timeFormat })}
                  </span>
                  {asset.creator && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(asset.creator.avatar_color ?? undefined) as CSSProperties}
                    >
                      {asset.creator.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span>Modificado</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">
                    {formatDateTimeInTZ(asset.updated_at, timezone, { timeFormat })}
                  </span>
                  {asset.updater && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(asset.updater.avatar_color ?? undefined) as CSSProperties}
                    >
                      {asset.updater.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="privacy-sensitive flex justify-between break-all font-mono text-[10px]">
                <span className="mr-2">ID</span>
                <span>{asset.id}</span>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
