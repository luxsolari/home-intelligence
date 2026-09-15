"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { upsertMultipleSettings } from "@/lib/actions/settings"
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

interface SettingsTransactionsProps {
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

export function SettingsTransactions({ settings, avgsByWindow }: SettingsTransactionsProps) {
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
    await upsertMultipleSettings([
      { key: "large_amount_multiplier", value: String(multiplier) },
      { key: "large_amount_window_months", value: String(windowMonths) },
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
    await upsertMultipleSettings([
      { key: "large_amount_multiplier", value: String(DEFAULT_MULTIPLIER) },
      { key: "large_amount_window_months", value: String(DEFAULT_WINDOW) },
    ])
    setSaving(false)
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="font-display text-lg font-semibold">Transacciones</h3>
        <p className="text-sm text-muted-foreground">Configuración de transacciones y badges automáticos</p>
      </div>

      <div className="rounded-lg border bg-muted/30 p-6 space-y-5">
        <div>
          <h4 className="font-medium">Monto Grande (Badge Automático)</h4>
          <p className="text-sm text-muted-foreground mt-1">
            Las transacciones que superen el umbral calculado mostrarán un badge &quot;💰 Monto Grande&quot;.
            El umbral se recalcula automáticamente en base al promedio de tus gastos.
          </p>
        </div>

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
            <p className="text-xs text-muted-foreground">
              Período histórico usado para calcular el promedio
            </p>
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
              Un gasto se considera &quot;grande&quot; cuando supera este múltiplo del promedio
            </p>
          </div>
        </div>

        {/* Live preview */}
        <div className={`flex items-start gap-3 rounded-md border px-4 py-3 ${hasEnoughData ? "" : "border-dashed"}`}>
          <TrendingUp className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium">
              Umbral calculado: {formatARS(computedThreshold)}
            </p>
            {hasEnoughData ? (
              <p className="text-xs text-muted-foreground">
                Promedio de {count} gastos en {WINDOW_LABELS[windowMonths].toLowerCase()} × {multiplier} = {formatARS(computedThreshold)}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Datos insuficientes en la ventana seleccionada ({count} gastos, se necesitan {LARGE_AMOUNT_MIN_COUNT}) — usando valor de reserva
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saved ? "Guardado" : "Guardar"}
        </Button>
        <Button variant="outline" onClick={handleReset} disabled={saving}>
          <RotateCcw className="mr-2 h-4 w-4" />
          Restaurar predeterminados
        </Button>
      </div>
    </div>
  )
}
