"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Switch } from "@/components/ui/switch"
import { upsertMultipleSettings } from "@/lib/actions/settings"
import { Loader2, RotateCcw, Save } from "lucide-react"
import { useRouter } from "next/navigation"
import { LoadingOverlay } from "@/components/ui/loading-overlay"

interface SettingsProjectionsProps {
  settings: Record<string, string>
}

type ProjectionModel = "prorated_current" | "actual_to_date" | "last_month"
type ProjectionSensitivity = "conservative" | "normal" | "aggressive"

const DEFAULT_EXPENSE_PROJECTION_MODEL: ProjectionModel = "actual_to_date"
const DEFAULT_SAVINGS_PROJECTION_MODEL: ProjectionModel = "prorated_current"
const DEFAULT_INCLUDE_TRANSFERS = true
const DEFAULT_PROJECTION_SENSITIVITY: ProjectionSensitivity = "normal"

function getProjectionHelp(model: ProjectionModel, context: "expense_kpi" | "savings") {
  if (context === "expense_kpi") {
    if (model === "prorated_current") {
      return "En Gasto estimado, Extrapolación mensual combina referencia del mes anterior con el ritmo del mes en curso: al inicio pesa más el histórico y luego converge al comportamiento actual."
    }
    if (model === "actual_to_date") {
      return "En Gasto estimado, muestra el valor acumulado a la fecha, sin proyección."
    }
    return "En Gasto estimado, toma el total de gastos del mes anterior como estimación de cierre."
  }

  if (context === "savings") {
    if (model === "prorated_current") {
      return "En Ahorro estimado, Extrapolación mensual proyecta ingresos y gastos al cierre de mes (estabilizado con histórico según sensibilidad)."
    }
    if (model === "actual_to_date") {
      return "En Ahorro estimado, usa ingresos y gastos acumulados a la fecha, sin proyección."
    }
    return "En Ahorro estimado, toma ingresos y gastos del mes anterior como referencia de cierre."
  }

  return ""
}

export function SettingsProjections({ settings }: SettingsProjectionsProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [savingsProjectionModel, setSavingsProjectionModel] = useState(
    settings.savings_projection_model ||
      settings.savings_projection_income_model ||
      DEFAULT_SAVINGS_PROJECTION_MODEL,
  )
  const [expenseKpiProjectionModel, setExpenseKpiProjectionModel] = useState(
    settings.expense_projection_model || DEFAULT_EXPENSE_PROJECTION_MODEL,
  )
  const [expenseProjectionIncludeTransfers, setExpenseProjectionIncludeTransfers] = useState(
    settings.expense_projection_include_transfers === "true" ? true : DEFAULT_INCLUDE_TRANSFERS,
  )
  const [savingsProjectionIncludeTransfers, setSavingsProjectionIncludeTransfers] = useState(
    settings.savings_projection_include_transfers === "true" ? true : DEFAULT_INCLUDE_TRANSFERS,
  )
  const [savingsProjectionSensitivity, setSavingsProjectionSensitivity] = useState<ProjectionSensitivity>(
    settings.projection_sensitivity === "conservative" ||
      settings.projection_sensitivity === "aggressive" ||
      settings.projection_sensitivity === "normal"
      ? settings.projection_sensitivity
      : settings.savings_projection_sensitivity === "conservative" ||
          settings.savings_projection_sensitivity === "aggressive" ||
          settings.savings_projection_sensitivity === "normal"
        ? settings.savings_projection_sensitivity
        : DEFAULT_PROJECTION_SENSITIVITY,
  )

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    await upsertMultipleSettings([
      { key: "savings_projection_model", value: savingsProjectionModel },
      { key: "expense_projection_model", value: expenseKpiProjectionModel },
      {
        key: "expense_projection_include_transfers",
        value: expenseProjectionIncludeTransfers ? "true" : "false",
      },
      {
        key: "savings_projection_include_transfers",
        value: savingsProjectionIncludeTransfers ? "true" : "false",
      },
      { key: "projection_sensitivity", value: savingsProjectionSensitivity },
    ])
    setSaving(false)
    setSaved(true)
    router.refresh()
    setTimeout(() => setSaved(false), 2000)
  }

  const handleResetDefaults = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    setSavingsProjectionModel(DEFAULT_SAVINGS_PROJECTION_MODEL)
    setExpenseKpiProjectionModel(DEFAULT_EXPENSE_PROJECTION_MODEL)
    setExpenseProjectionIncludeTransfers(DEFAULT_INCLUDE_TRANSFERS)
    setSavingsProjectionIncludeTransfers(DEFAULT_INCLUDE_TRANSFERS)
    setSavingsProjectionSensitivity(DEFAULT_PROJECTION_SENSITIVITY)
    await upsertMultipleSettings([
      { key: "savings_projection_model", value: DEFAULT_SAVINGS_PROJECTION_MODEL },
      { key: "expense_projection_model", value: DEFAULT_EXPENSE_PROJECTION_MODEL },
      {
        key: "expense_projection_include_transfers",
        value: DEFAULT_INCLUDE_TRANSFERS ? "true" : "false",
      },
      {
        key: "savings_projection_include_transfers",
        value: DEFAULT_INCLUDE_TRANSFERS ? "true" : "false",
      },
      { key: "projection_sensitivity", value: DEFAULT_PROJECTION_SENSITIVITY },
    ])
    setSaving(false)
    setResetDone(true)
    router.refresh()
    setTimeout(() => setResetDone(false), 2000)
  }

  return (
    <div className="relative space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="font-serif text-lg font-semibold">Proyecciones</h3>
        <p className="text-sm text-muted-foreground">Configura por separado qué modelo usa cada KPI proyectado del dashboard</p>
      </div>

      <div className="rounded-md border border-border bg-muted/30 p-4">
        <p className="text-sm font-medium">Supuestos de cálculo</p>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
          <li>Ingresos y gastos proyectados usan el modelo seleccionado para cada KPI.</li>
          <li>La sensibilidad solo afecta el modelo <strong>Extrapolación mensual</strong>.</li>
          <li>El switch de transferencias se aplica por separado a <strong>Gasto estimado</strong> y <strong>Ahorro estimado</strong>.</li>
          <li>Las transferencias a ahorros <strong>nunca</strong> se incluyen en las proyecciones, incluso cuando el toggle está activado (son dinero que se está guardando).</li>
          <li>Cuando activado, se incluyen todas las otras transferencias que impactan balance.</li>
          <li>La tarjeta de <strong>Balance del mes</strong> mantiene su lógica de balance operativo.</li>
        </ul>
      </div>

      <div className="space-y-4">
        <div className="space-y-2 rounded-md border border-border p-4">
          <Label htmlFor="expense-kpi-projection-model">Modelo de gastos mensuales proyectados</Label>
          <Select value={expenseKpiProjectionModel} onValueChange={setExpenseKpiProjectionModel}>
            <SelectTrigger id="expense-kpi-projection-model">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="prorated_current">Extrapolación mensual</SelectItem>
              <SelectItem value="actual_to_date">Sin proyección</SelectItem>
              <SelectItem value="last_month">Mes anterior</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {getProjectionHelp(expenseKpiProjectionModel as ProjectionModel, "expense_kpi")}
          </p>
          <p className="text-xs text-muted-foreground">Predeterminado: <strong>Sin proyección</strong>.</p>
          <div className="flex items-center justify-between rounded-md border border-border/60 bg-muted/30 px-3 py-2">
            <span className="text-xs text-muted-foreground">Incluir transferencias (excepto a ahorros)</span>
            <Switch
              checked={expenseProjectionIncludeTransfers}
              onCheckedChange={setExpenseProjectionIncludeTransfers}
              aria-label="Incluir transferencias en Gasto estimado"
            />
          </div>
          <p className="text-xs text-muted-foreground">Predeterminado: <strong>Sí</strong>.</p>
          <p className="text-xs text-muted-foreground">Afecta la tarjeta <strong>Gasto estimado</strong>. Las transferencias a ahorros se excluyen automáticamente.</p>
        </div>

        <div className="space-y-3 rounded-md border border-border p-4">
          <Label htmlFor="savings-projection-model">Modelo de ahorro mensual proyectado</Label>
          <Select value={savingsProjectionModel} onValueChange={setSavingsProjectionModel}>
            <SelectTrigger id="savings-projection-model">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="prorated_current">Extrapolación mensual</SelectItem>
              <SelectItem value="actual_to_date">Sin proyección</SelectItem>
              <SelectItem value="last_month">Mes anterior</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            {getProjectionHelp(savingsProjectionModel as ProjectionModel, "savings")}
          </p>
          <p className="text-xs text-muted-foreground">Predeterminado: <strong>Extrapolación mensual</strong>.</p>
          <div className="flex items-center justify-between rounded-md border border-border/60 bg-muted/30 px-3 py-2">
            <span className="text-xs text-muted-foreground">Incluir transferencias (excepto a ahorros)</span>
            <Switch
              checked={savingsProjectionIncludeTransfers}
              onCheckedChange={setSavingsProjectionIncludeTransfers}
              aria-label="Incluir transferencias en Ahorro estimado"
            />
          </div>
          <p className="text-xs text-muted-foreground">Predeterminado: <strong>Sí</strong>.</p>
          <p className="text-xs text-muted-foreground">Afecta la tarjeta <strong>Ahorro estimado</strong>. Las transferencias a ahorros se excluyen automáticamente.</p>
        </div>

        <div className="space-y-2 rounded-md border border-border p-4">
          <Label htmlFor="projection-sensitivity">Sensibilidad</Label>
          <Select
            value={savingsProjectionSensitivity}
            onValueChange={(value) => setSavingsProjectionSensitivity(value as ProjectionSensitivity)}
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
        <Button type="button" variant="outline" onClick={handleResetDefaults} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
          {resetDone ? "Predeterminados restaurados" : "Restaurar predeterminados"}
        </Button>
        <Button onClick={handleSave} disabled={saving || resetDone}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saved ? "Guardado" : "Guardar cambios"}
        </Button>
      </div>
    </div>
  )
}
