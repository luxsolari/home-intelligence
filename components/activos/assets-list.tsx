"use client"

import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Trash2, TrendingUp } from "lucide-react"
import { deleteAsset } from "@/lib/actions/assets"
import type { Asset } from "@/lib/types"
import { AssetForm } from "./asset-form"
import { useRouter } from "next/navigation"

interface AssetsListProps {
  assets: Asset[]
}

export function AssetsList({ assets }: AssetsListProps) {
  const router = useRouter()

  async function handleDelete(id: string) {
    if (!confirm("¿Estas seguro de eliminar este activo?")) return

    const result = await deleteAsset(id)
    if (result.success) {
      router.refresh()
    } else {
      alert(result.error)
    }
  }

  if (assets.length === 0) {
    return (
      <Card className="p-12 text-center">
        <div className="flex flex-col items-center justify-center gap-2 text-muted-foreground">
          <TrendingUp className="h-12 w-12 opacity-20" />
          <p className="text-lg">No hay activos registrados</p>
          <p className="text-sm">Comienza agregando tu primer activo</p>
        </div>
      </Card>
    )
  }

  return (
    <div className="space-y-4">
      <h2 className="font-serif text-xl font-bold">Activos ({assets.length})</h2>

      <div className="space-y-3">
        {assets.map((asset) => (
          <Card key={asset.id} className="p-4">
            <div className="flex items-start justify-between">
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold">{asset.name}</h3>
                  {asset.asset_type && (
                    <Badge variant="outline" className="text-xs">
                      {asset.asset_type}
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap gap-4 text-sm">
                  {asset.amount_usd > 0 && (
                    <div>
                      <span className="text-muted-foreground">USD: </span>
                      <span className="font-mono font-semibold">${asset.amount_usd.toFixed(2)}</span>
                    </div>
                  )}
                  {asset.amount_ars > 0 && (
                    <div>
                      <span className="text-muted-foreground">ARS: </span>
                      <span className="font-mono font-semibold">${asset.amount_ars.toLocaleString("es-AR")}</span>
                    </div>
                  )}
                  {asset.platform && (
                    <div>
                      <span className="text-muted-foreground">Plataforma: </span>
                      <span>{asset.platform}</span>
                    </div>
                  )}
                </div>

                {asset.notes && <p className="text-sm text-muted-foreground">{asset.notes}</p>}

                <p className="text-xs text-muted-foreground">
                  Actualizado: {new Date(asset.last_updated).toLocaleDateString("es-AR")}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <AssetForm
                  asset={asset}
                  trigger={
                    <Button variant="ghost" size="sm">
                      Editar
                    </Button>
                  }
                />
                <Button variant="ghost" size="sm" onClick={() => handleDelete(asset.id)}>
                  <Trash2 className="h-4 w-4 text-red-600" />
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>
    </div>
  )
}
