"use client"

import { useState, useCallback } from "react"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Slider } from "@/components/ui/slider"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import type { Asset } from "@/lib/types"

interface RebalanceModeProps {
  assets: Asset[]
  portfolioTotal: number
  open: boolean
  onOpenChange: (open: boolean) => void
  onSave: (allocations: Record<string, number>) => void
}

/**
 * Calcula el porcentaje inicial de cada activo respecto al total del portafolio.
 * Si el total es 0, asigna 0% a todos.
 */
function initAllocations(assets: Asset[], portfolioTotal: number): Record<string, number> {
  const result: Record<string, number> = {}
  for (const asset of assets) {
    const pct =
      portfolioTotal > 0
        ? Math.round((asset.amount_usd / portfolioTotal) * 100)
        : 0
    result[asset.id] = pct
  }
  return result
}

export function RebalanceMode({
  assets,
  portfolioTotal,
  open,
  onOpenChange,
  onSave,
}: RebalanceModeProps) {
  const [allocations, setAllocations] = useState<Record<string, number>>(() =>
    initAllocations(assets, portfolioTotal),
  )

  // Reinicializar las asignaciones cada vez que el modal se abre.
  // Patrón recomendado de React: ajustar estado durante el render al
  // detectar el cambio de `open`, en lugar de usar un efecto (evita el
  // setState sincrónico dentro de useEffect).
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) {
      setAllocations(initAllocations(assets, portfolioTotal))
    }
  }

  const totalAsignado = Object.values(allocations).reduce((sum, v) => sum + v, 0)
  const disponible = 100 - totalAsignado
  const excedido = totalAsignado > 100

  const handleSliderChange = useCallback((assetId: string, value: number[]) => {
    setAllocations((prev) => ({ ...prev, [assetId]: value[0] }))
  }, [])

  const handleSave = () => {
    onSave(allocations)
    onOpenChange(false)
  }

  const handleCancel = () => {
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" overlayClassName="bg-black/45 backdrop-blur-sm">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold">Rebalancear Portafolio</DialogTitle>
        </DialogHeader>

        {/* Lista de activos con sliders */}
        <div className="space-y-5 py-1">
          {assets.map((asset) => {
            const pct = allocations[asset.id] ?? 0
            // Deshabilitar el slider si el total ya llegó a 100% y este activo está en 0
            // (no podría subir sin exceder el límite)
            const otrosTotal = totalAsignado - pct
            const sliderDisabled = otrosTotal >= 100 && pct === 0

            return (
              <div key={asset.id} className="space-y-2">
                {/* Etiqueta: nombre + porcentaje actual */}
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-sm text-muted-foreground truncate">{asset.name}</span>
                  <span className="font-mono text-sm font-bold shrink-0">{pct}%</span>
                </div>

                {/* Slider */}
                <Slider
                  min={0}
                  max={100}
                  step={1}
                  value={[pct]}
                  onValueChange={(val) => handleSliderChange(asset.id, val)}
                  disabled={sliderDisabled}
                  aria-label={`Asignación para ${asset.name}`}
                />
              </div>
            )
          })}
        </div>

        {/* Resumen */}
        <div className="rounded-lg bg-muted/50 px-4 py-3 space-y-1.5 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Total Asignado</span>
            <span
              className={cn(
                "font-mono font-semibold",
                excedido ? "text-destructive" : "text-green-600 dark:text-green-400",
              )}
            >
              {totalAsignado.toFixed(1)}%
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-muted-foreground">Disponible</span>
            <span
              className={cn(
                "font-mono font-semibold",
                excedido ? "text-destructive" : "text-foreground",
              )}
            >
              {disponible.toFixed(1)}%
            </span>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleCancel}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={excedido}>
            Guardar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
