"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { upsertGlobalSetting } from "@/lib/actions/settings"
import {
  LARGE_AMOUNT_WINDOWS,
  LARGE_AMOUNT_MULTIPLIERS,
  LARGE_AMOUNT_MIN_COUNT,
  type LargeAmountWindow,
  type LargeAmountMultiplier,
  type WindowAvg,
} from "@/lib/large-amount-config"
import { Loader2, Save, RotateCcw, TrendingUp } from "lucide-react"
import { useRouter } from "next/navigation"
import { LoadingOverlay } from "@/components/ui/loading-overlay"

interface SettingsTransaccionesProps {
  settings: Record<string, string>
  avgsByWindow: Record<LargeAmountWindow, WindowAvg>
}

const DEFAULT_MULTIPLIER: LargeAmountMultiplier = 3
const DEFAULT_WINDOW: LargeAmountWindow = 6
const FALLBACK = 100000

const WINDOW_LABELS: Record<LargeAmountWindow, string> = {
  3: "Últimos 3 meses",
  6: "Últimos 6 meses",
  12: "Último año",
}

const MULTIPLIER_LABELS: Record<LargeAmountMultiplier, string> = {
  2: "2× el promedio",
  3: "3× el promedio",
  5: "5× el promedio",
}

function formatARS(n: number) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(n)
}

export function SettingsTransacciones({ settings, avgsByWindow }: SettingsTransaccionesProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const [multiplier, setMultiplier] = useState<LargeAmountMultiplier>(
    (Number(settings.large_amount_multiplier) as LargeAmountMultiplier) || DEFAULT_MULTIPLIER,
  )
  const [windowMonths, setWindowMonths] = useState<LargeAmountWindow>(
    (Number(settings.large_amount_window_months) as LargeAmountWindow) || DEFAULT_WINDOW,
  )

  const { avg, count } = avgsByWindow[windowMonths] ?? { avg: FALLBACK, count: 0 }
  const hasEnoughData = count >= LARGE_AMOUNT_MIN_COUNT
  const computedThreshold = hasEnoughData ? Math.round(avg * multiplier) : FALLBACK

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    await Promise.all([
      upsertGlobalSetting("large_amount_multiplier", String(multiplier)),
      upsertGlobalSetting("large_amount_window_months", String(windowMonths)),
    ])
    setSaving(false)
    setSaved(true)
    router.refresh()
    setTimeout(() => setSaved(false), 2000)
  }

  const handleReset = async () => {
    setSaving(true)
    setMultiplier(DEFAULT_MULTIPLIER)
    setWindowMonths(DEFAULT_WINDOW)
    await Promise.all([
      upsertGlobalSetting("large_amount_multiplier", String(DEFAULT_MULTIPLIER)),
      upsertGlobalSetting("large_amount_window_months", String(DEFAULT_WINDOW)),
    ])
    setSaving(false)
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="tri-section-heading mb-2">Monto Grande (Badge Automático)</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Las transacciones que superen el umbral calculado mostrarán un badge &quot;💰 Monto Grande&quot;.
          El umbral se recalcula en base al promedio global de gastos y aplica para todos los usuarios.
        </p>
      </div>

      <div className="border p-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="window-months">Ventana de cálculo</Label>
            <Select
              value={String(windowMonths)}
              onValueChange={(v) => setWindowMonths(Number(v) as LargeAmountWindow)}
            >
              <SelectTrigger id="window-months">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LARGE_AMOUNT_WINDOWS.map((w) => (
                  <SelectItem key={w} value={String(w)}>{WINDOW_LABELS[w]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Período histórico para calcular el promedio</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="multiplier">Multiplicador</Label>
            <Select
              value={String(multiplier)}
              onValueChange={(v) => setMultiplier(Number(v) as LargeAmountMultiplier)}
            >
              <SelectTrigger id="multiplier">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LARGE_AMOUNT_MULTIPLIERS.map((m) => (
                  <SelectItem key={m} value={String(m)}>{MULTIPLIER_LABELS[m]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Un gasto es &quot;grande&quot; cuando supera este múltiplo del promedio
            </p>
          </div>
        </div>

        <div className={`flex items-start gap-3 border px-4 py-3 ${hasEnoughData ? "" : "border-dashed"}`}>
          <TrendingUp className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium">Umbral calculado: {formatARS(computedThreshold)}</p>
            {hasEnoughData ? (
              <p className="text-xs text-muted-foreground">
                Promedio de {count} gastos ({WINDOW_LABELS[windowMonths].toLowerCase()}) × {multiplier} = {formatARS(computedThreshold)}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Datos insuficientes ({count} gastos, se necesitan {LARGE_AMOUNT_MIN_COUNT}) — usando valor de reserva
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button pending={saving} size="sm" onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saved ? "Guardado" : "Guardar"}
        </Button>
        <Button pending={saving} size="sm" variant="outline" onClick={handleReset} disabled={saving}>
          <RotateCcw className="mr-2 h-4 w-4" />
          Restaurar
        </Button>
      </div>
    </div>
  )
}
