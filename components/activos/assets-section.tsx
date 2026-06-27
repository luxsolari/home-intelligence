"use client"

import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Card, CardContent } from "@/components/ui/card"
import { Edit2, Trash2 } from "lucide-react"
import type { Asset } from "@/lib/types"

const ASSET_TYPE_LABELS: Record<string, string> = {
  crypto: "Cripto",
  stocks: "Acciones",
  savings: "Ahorros",
  other: "Otro",
}

interface AssetsSectionProps {
  assets: Asset[]
  onEdit: (asset: Asset) => void
  onDelete: (id: string) => void
}

export function AssetsSection({ assets, onEdit, onDelete }: AssetsSectionProps) {
  if (assets.length === 0) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-10">
          <p className="text-sm text-muted-foreground text-center">
            No hay activos aún. Agregá uno para comenzar.
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-2">
      {assets.map((asset) => (
        <div
          key={asset.id}
          className="flex items-center gap-3 hover:bg-muted/50 rounded-md p-4 transition-colors"
        >
          {/* Info section */}
          <div className="min-w-0 flex-1 space-y-1">
            {/* Name & Badges row */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="font-semibold truncate">{asset.name}</span>
              {asset.asset_type && (
                <Badge variant="outline" className="text-xs shrink-0">
                  {ASSET_TYPE_LABELS[asset.asset_type] ?? asset.asset_type}
                </Badge>
              )}
              {asset.ticker && (
                <Badge className="text-xs shrink-0">
                  {asset.ticker}
                </Badge>
              )}
            </div>

            {/* Details row */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
              <span className="privacy-sensitive font-mono text-sm">
                US${asset.amount_usd.toFixed(2)}
              </span>
              <span className="privacy-sensitive font-mono text-sm">
                ${asset.amount_ars.toFixed(2)}
              </span>
              {asset.quantity != null && asset.ticker && (
                <span className="privacy-sensitive font-mono text-xs text-muted-foreground">
                  {asset.quantity} {asset.ticker}
                </span>
              )}
            </div>
          </div>

          {/* Action buttons */}
          <div className="flex items-center gap-1 shrink-0">
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0"
              onClick={() => onEdit(asset)}
              aria-label={`Editar ${asset.name}`}
            >
              <Edit2 className="h-4 w-4" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="h-8 w-8 p-0 text-destructive hover:text-destructive"
              onClick={() => onDelete(asset.id)}
              aria-label={`Eliminar ${asset.name}`}
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          </div>
        </div>
      ))}
    </div>
  )
}
