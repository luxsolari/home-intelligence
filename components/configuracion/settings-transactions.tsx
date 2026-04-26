"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { upsertMultipleSettings } from "@/lib/actions/settings"
import { Loader2, Save } from "lucide-react"
import { useRouter } from "next/navigation"
import { LoadingOverlay } from "@/components/ui/loading-overlay"

interface SettingsTransactionsProps {
  settings: Record<string, string>
}

const DEFAULT_LARGE_AMOUNT_THRESHOLD = "100000"

export function SettingsTransactions({ settings }: SettingsTransactionsProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [largeAmountThreshold, setLargeAmountThreshold] = useState(
    settings.large_amount_threshold || DEFAULT_LARGE_AMOUNT_THRESHOLD
  )

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    
    await upsertMultipleSettings([
      { key: "large_amount_threshold", value: largeAmountThreshold },
    ])
    
    setSaving(false)
    setSaved(true)
    router.refresh()
    setTimeout(() => setSaved(false), 2000)
  }

  const handleReset = () => {
    setLargeAmountThreshold(DEFAULT_LARGE_AMOUNT_THRESHOLD)
  }

  return (
    <div className="space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="font-serif text-lg font-semibold">Transacciones</h3>
        <p className="text-sm text-muted-foreground">Configuración de transacciones y badges automáticos</p>
      </div>

      {/* Large Amount Threshold */}
      <div className="rounded-lg border bg-muted/30 p-6 space-y-4">
        <div>
          <h4 className="font-medium mb-2">Monto Grande (Badge Automático)</h4>
          <p className="text-sm text-muted-foreground mb-4">
            Las transacciones que excedan este monto mostrarán un badge &quot;💰 Monto Grande&quot;
          </p>
        </div>

        <div className="max-w-xs space-y-2">
          <Label htmlFor="large-amount-threshold">Umbral (ARS)</Label>
          <Input
            id="large-amount-threshold"
            type="number"
            value={largeAmountThreshold}
            onChange={(e) => setLargeAmountThreshold(e.target.value)}
            placeholder="100000"
            min="0"
            step="1000"
          />
          <p className="text-xs text-muted-foreground">
            Valor por defecto: {DEFAULT_LARGE_AMOUNT_THRESHOLD}
          </p>
        </div>
      </div>

      {/* Buttons */}
      <div className="flex gap-2">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Guardar
        </Button>
        <Button variant="outline" onClick={handleReset}>
          Restaurar Valores Predeterminados
        </Button>
        {saved && <p className="text-sm font-bold text-foreground flex items-center">✓ Guardado</p>}
      </div>
    </div>
  )
}
