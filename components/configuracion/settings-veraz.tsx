"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { upsertMultipleSettings } from "@/lib/actions/settings"
import { formatDateCompactAR } from "@/lib/utils"
import {
  addDaysToDateTime,
  combineDateOnlyAndTimeToISOString,
  daysUntilDateTime,
  normalizeDateOnly,
} from "@/lib/date-utils"
import { Loader2, RotateCcw, Save, ShieldCheck } from "lucide-react"
import { useRouter } from "next/navigation"
import { LoadingOverlay } from "@/components/ui/loading-overlay"

interface SettingsVerazProps {
  settings: Record<string, string>
}

const DEFAULT_LAST_VERAZ = ""
const DEFAULT_VERAZ_INTERVAL = "90"

export function SettingsVeraz({ settings }: SettingsVerazProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [lastDate, setLastDate] = useState(normalizeDateOnly(settings.ultimo_veraz || DEFAULT_LAST_VERAZ))
  const [interval, setInterval] = useState(settings.veraz_interval_days || DEFAULT_VERAZ_INTERVAL)

  const lastCheckIso = combineDateOnlyAndTimeToISOString(lastDate, "00:00")
  const nextCheckDate = lastCheckIso ? addDaysToDateTime(lastCheckIso, parseInt(interval, 10)) : null
  const daysUntil = nextCheckDate ? daysUntilDateTime(nextCheckDate.toISOString()) : null

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    const lastCheckValue = combineDateOnlyAndTimeToISOString(lastDate, "00:00") || ""
    await upsertMultipleSettings([
      { key: "ultimo_veraz", value: lastCheckValue },
      { key: "veraz_interval_days", value: interval },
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
    setLastDate(DEFAULT_LAST_VERAZ)
    setInterval(DEFAULT_VERAZ_INTERVAL)
    await upsertMultipleSettings([
      { key: "ultimo_veraz", value: DEFAULT_LAST_VERAZ },
      { key: "veraz_interval_days", value: DEFAULT_VERAZ_INTERVAL },
    ])
    setSaving(false)
    setResetDone(true)
    router.refresh()
    setTimeout(() => setResetDone(false), 2000)
  }

  return (
    <div className="space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="font-display text-lg font-semibold">Veraz</h3>
        <p className="text-sm text-muted-foreground">Configuracion del recordatorio de chequeo gratuito de Veraz</p>
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="last-veraz">Fecha ultimo chequeo</Label>
          <Input
            id="last-veraz"
            type="date"
            value={lastDate}
            onChange={(e) => setLastDate(e.target.value)}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="veraz-interval">Intervalo de recordatorio</Label>
          <Select value={interval} onValueChange={setInterval}>
            <SelectTrigger id="veraz-interval">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="30">Cada 30 dias</SelectItem>
              <SelectItem value="60">Cada 60 dias</SelectItem>
              <SelectItem value="90">Cada 90 dias (recomendado)</SelectItem>
              <SelectItem value="180">Cada 180 dias</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Frecuencia del recordatorio en la campana de notificaciones</p>
        </div>

        {nextCheckDate && (
          <Card className={`p-4 ${daysUntil !== null && daysUntil <= 0 ? "border-expense bg-expense/5" : daysUntil !== null && daysUntil <= 14 ? "border-primary/40 bg-primary/5" : ""}`}>
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">
                  Proximo chequeo: {formatDateCompactAR(nextCheckDate)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {daysUntil !== null && daysUntil <= 0
                    ? "Ya disponible - consulta gratis habilitada"
                    : `Faltan ${daysUntil} dias`}
                </p>
              </div>
            </div>
          </Card>
        )}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Button pending={saving} className="w-full sm:w-auto" type="button" variant="outline" onClick={handleResetDefaults} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
          {resetDone ? "Predeterminados restaurados" : "Restaurar predeterminados"}
        </Button>
        <Button pending={saving} className="w-full sm:w-auto" onClick={handleSave} disabled={saving || resetDone}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saved ? "Guardado" : "Guardar cambios"}
        </Button>
      </div>
    </div>
  )
}
