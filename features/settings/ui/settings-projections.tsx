"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/choice-controls"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/pickers"
import { Switch } from "@/components/ui/choice-controls"
import { upsertMultipleGlobalSettings } from "@/features/settings/actions"
import { AlertCircle, Loader2, RotateCcw, Save } from "lucide-react"
import { useRouter } from "next/navigation"
import { LoadingOverlay } from "@/components/ui/button"

interface SettingsProjectionsProps {
  settings: Record<string, string>
}

type ProjectionModel = "prorated_current" | "actual_to_date" | "last_month"
type ProjectionSensitivity = "conservative" | "normal" | "aggressive"

const DEFAULT_PROJECTION_MODEL: ProjectionModel = "prorated_current"
const DEFAULT_INCLUDE_TRANSFERS = true
const DEFAULT_INCLUDE_SCHEDULED_EXPENSES = true
const DEFAULT_PROJECTION_SENSITIVITY: ProjectionSensitivity = "normal"

function getProjectionHelp(model: ProjectionModel): string {
  if (model === "prorated_current") {
    return "Extrapolación mensual combina la referencia del mes anterior con el ritmo del mes en curso: al inicio pesa más el histórico y luego converge al comportamiento actual."
  }
  if (model === "actual_to_date") {
    return "Sin proyección: Ahorro estimado y Gasto estimado muestran el valor acumulado a la fecha, sin proyectar el resto del mes."
  }
  return "Toma los ingresos y gastos del mes anterior como estimación de cierre."
}

export function SettingsProjections({ settings }: SettingsProjectionsProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [projectionModel, setProjectionModel] = useState<ProjectionModel>(
    settings.projection_model === "actual_to_date" ||
      settings.projection_model === "last_month" ||
      settings.projection_model === "prorated_current"
      ? settings.projection_model
      : DEFAULT_PROJECTION_MODEL,
  )
  const [includeTransfers, setIncludeTransfers] = useState(settings.projection_include_transfers !== "false")
  const [includeScheduledExpenses, setIncludeScheduledExpenses] = useState(
    settings.projection_include_scheduled_expenses !== "false",
  )
  const [projectionSensitivity, setProjectionSensitivity] = useState<ProjectionSensitivity>(
    settings.projection_sensitivity === "conservative" ||
      settings.projection_sensitivity === "aggressive" ||
      settings.projection_sensitivity === "normal"
      ? settings.projection_sensitivity
      : DEFAULT_PROJECTION_SENSITIVITY,
  )

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    setSaveError(null)
    try {
      const result = await upsertMultipleGlobalSettings([
        { key: "projection_model", value: projectionModel },
        { key: "projection_include_transfers", value: includeTransfers ? "true" : "false" },
        { key: "projection_include_scheduled_expenses", value: includeScheduledExpenses ? "true" : "false" },
        { key: "projection_sensitivity", value: projectionSensitivity },
      ])

      if (!result.success) {
        setSaveError(result.error || "No se pudieron guardar los cambios")
        return
      }

      setSaved(true)
      router.refresh()
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setSaveError("Ocurrió un error inesperado al guardar")
    } finally {
      setSaving(false)
    }
  }

  const handleResetDefaults = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    setSaveError(null)
    try {
      const result = await upsertMultipleGlobalSettings([
        { key: "projection_model", value: DEFAULT_PROJECTION_MODEL },
        { key: "projection_include_transfers", value: DEFAULT_INCLUDE_TRANSFERS ? "true" : "false" },
        {
          key: "projection_include_scheduled_expenses",
          value: DEFAULT_INCLUDE_SCHEDULED_EXPENSES ? "true" : "false",
        },
        { key: "projection_sensitivity", value: DEFAULT_PROJECTION_SENSITIVITY },
      ])

      if (!result.success) {
        setSaveError(result.error || "No se pudieron restaurar los valores")
        return
      }

      setProjectionModel(DEFAULT_PROJECTION_MODEL)
      setIncludeTransfers(DEFAULT_INCLUDE_TRANSFERS)
      setIncludeScheduledExpenses(DEFAULT_INCLUDE_SCHEDULED_EXPENSES)
      setProjectionSensitivity(DEFAULT_PROJECTION_SENSITIVITY)
      setResetDone(true)
      router.refresh()
      setTimeout(() => setResetDone(false), 2000)
    } catch {
      setSaveError("Ocurrió un error inesperado al restaurar")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="font-display text-lg font-semibold">Proyecciones</h3>
        <p className="text-sm text-muted-foreground">
          Valores predeterminados del hogar para Ahorro estimado y Gasto estimado en el resumen.
        </p>
      </div>

      <div className="border border-border bg-muted/30 p-4">
        <p className="text-sm font-medium">Supuestos de cálculo</p>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
          <li>Ahorro estimado y Gasto estimado usan el mismo modelo, sensibilidad y transferencias: son dos vistas (ahorro vs. gasto) de una única proyección, no configuraciones independientes.</li>
          <li>La sensibilidad solo afecta el modelo <strong>Extrapolación mensual</strong>.</li>
          <li>Las transferencias a reservas <strong>nunca</strong> se incluyen en las proyecciones, incluso cuando el toggle está activado (son dinero que se está guardando).</li>
          <li>Cuando “Incluir gastos programados” está activo, los movimientos programados (Bola de Cristal) del resto del mes actúan como piso del gasto proyectado — nunca se suman al valor estadístico, para no contar un mismo gasto dos veces.</li>
          <li>Esta configuración fija el <strong>predeterminado del hogar</strong>. Cada integrante puede apartarse desde las fichas de «Proyección de cierre» en el resumen, y esa preferencia sólo afecta su propia vista.</li>
        </ul>
      </div>

      <div className="space-y-4">
        <div className="space-y-2 border border-border p-4">
          <Label htmlFor="projection-model">Modelo de proyección</Label>
          <Select value={projectionModel} onValueChange={(value) => setProjectionModel(value as ProjectionModel)}>
            <SelectTrigger id="projection-model">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="prorated_current">Extrapolación mensual</SelectItem>
              <SelectItem value="actual_to_date">Sin proyección</SelectItem>
              <SelectItem value="last_month">Mes anterior</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{getProjectionHelp(projectionModel)}</p>
          <p className="text-xs text-muted-foreground">Predeterminado: <strong>Extrapolación mensual</strong>.</p>
        </div>

        <div className="space-y-3 border border-border p-4">
          <div className="flex items-center justify-between border border-border/60 bg-muted/30 px-3 py-2">
            <span className="text-xs text-muted-foreground">Incluir transferencias (excepto a reservas)</span>
            <Switch
              checked={includeTransfers}
              onCheckedChange={setIncludeTransfers}
              aria-label="Incluir transferencias en las proyecciones"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Predeterminado: <strong>Sí</strong>. Las transferencias a reservas se excluyen automáticamente.
          </p>

          <div className="flex items-center justify-between border border-border/60 bg-muted/30 px-3 py-2">
            <span className="text-xs text-muted-foreground">Incluir gastos programados (Bola de Cristal)</span>
            <Switch
              checked={includeScheduledExpenses}
              onCheckedChange={setIncludeScheduledExpenses}
              aria-label="Incluir gastos programados en Gasto estimado"
              disabled={projectionModel === "actual_to_date"}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Predeterminado: <strong>Sí</strong>. No aplica cuando el modelo es “Sin proyección”.
          </p>
        </div>

        <div className="space-y-2 border border-border p-4">
          <Label htmlFor="projection-sensitivity">Sensibilidad</Label>
          <Select
            value={projectionSensitivity}
            onValueChange={(value) => setProjectionSensitivity(value as ProjectionSensitivity)}
          >
            <SelectTrigger id="projection-sensitivity">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="conservative">Conservador (más peso al mes anterior)</SelectItem>
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="aggressive">Agresivo (más peso a la extrapolación mensual)</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Ajusta cuánto influye el mes anterior cuando el modelo elegido es <strong>Extrapolación mensual</strong>.
          </p>
          <p className="text-xs text-muted-foreground">Predeterminado: <strong>Normal</strong>.</p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button pending={saving} type="button" variant="outline" onClick={handleResetDefaults} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
          {resetDone ? "Predeterminados restaurados" : "Restaurar predeterminados"}
        </Button>
        <Button pending={saving} onClick={handleSave} disabled={saving || resetDone}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saved ? "Guardado" : "Guardar cambios"}
        </Button>
      </div>

      {saveError && (
        <div className="flex items-center gap-2 border border-expense/40 bg-expense/10 px-3 py-2 text-xs text-expense">
          <AlertCircle className="h-4 w-4" /> {saveError}
        </div>
      )}
    </div>
  )
}
