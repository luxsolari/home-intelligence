"use client"

import { useState } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Trash2, TrendingUp } from "lucide-react"
import { deleteAsset } from "@/lib/actions/assets"
import type { Asset } from "@/lib/types"
import { AssetForm } from "./asset-form"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { getCategoryBadgeStyle, cn } from "@/lib/utils"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { useTimeFormat } from "@/components/providers/time-format-context"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"

interface AssetsListProps {
  assets: Asset[]
}

export function AssetsList({ assets }: AssetsListProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  const router = useRouter()
  const { toast } = useToast()
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [assetToDelete, setAssetToDelete] = useState<Asset | null>(null)

  async function handleDelete() {
    if (!assetToDelete) return

    const result = await deleteAsset(assetToDelete.id)
    setDeleteDialogOpen(false)
    setAssetToDelete(null)
    
    if (result.success && !result.pending) {
      router.refresh()
      toast({
        title: "Activo eliminado",
        description: "El activo se eliminó correctamente",
      })
    } else if (result.pending) {
      toast({
        title: "Solicitud enviada",
        description: "Tu pedido de eliminación fue enviado al administrador",
      })
    } else {
      toast({
        title: "Error al eliminar activo",
        description: result.error,
        variant: "destructive",
      })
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
      <h2 className="font-serif text-xl font-bold">
        Activos (<span className="privacy-sensitive">{assets.length}</span>)
      </h2>

      <div className="space-y-3">
        {assets.map((asset) => (
          <Card key={asset.id} className="p-4">
            <div className="flex items-start justify-between">
              <div className="flex-1 space-y-2">
                <div className="flex items-center gap-2">
                  <h3 className="privacy-sensitive font-semibold">{asset.name}</h3>
                  {asset.asset_type && (
                    <Badge className={cn("text-xs", getCategoryBadgeStyle())}>
                      {asset.asset_type}
                    </Badge>
                  )}
                </div>

                <div className="flex flex-wrap gap-4 text-sm">
                  {asset.amount_usd > 0 && (
                    <div>
                      <span className="text-muted-foreground">USD: </span>
                      <span className="privacy-sensitive font-mono font-semibold">${asset.amount_usd.toFixed(2)}</span>
                    </div>
                  )}
                  {asset.amount_ars > 0 && (
                    <div>
                      <span className="text-muted-foreground">ARS: </span>
                      <span className="privacy-sensitive font-mono font-semibold">${asset.amount_ars.toLocaleString("es-AR")}</span>
                    </div>
                  )}
                  {asset.platform && (
                    <div>
                      <span className="text-muted-foreground">Plataforma: </span>
                      <span className="privacy-sensitive">{asset.platform}</span>
                    </div>
                  )}
                </div>

                {asset.notes && <p className="privacy-sensitive text-sm text-muted-foreground">{asset.notes}</p>}

                <div className="text-xs text-muted-foreground mt-2">
                  Actualizado: {formatDateTimeInTZ(asset.last_updated, timezone, { timeFormat })}
                </div>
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
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setAssetToDelete(asset)
                    setDeleteDialogOpen(true)
                  }}
                >
                  <Trash2 className="h-4 w-4 text-red-600" />
                </Button>
              </div>
            </div>
          </Card>
        ))}
      </div>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar activo</AlertDialogTitle>
            <AlertDialogDescription>
              ¿Estas seguro de eliminar <strong>{assetToDelete?.name}</strong>? Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-expense text-expense-foreground">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
