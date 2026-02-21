"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { upsertMultipleSettings } from "@/lib/actions/settings"
import { Loader2, Save, ShieldCheck } from "lucide-react"
import { useRouter } from "next/navigation"

interface SettingsVerazProps {
  settings: Record<string, string>
}

export function SettingsVeraz({ settings }: SettingsVerazProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [lastDate, setLastDate] = useState(settings.ultimo_veraz || "")
  const [interval, setInterval] = useState(settings.veraz_interval_days || "90")

  const nextCheck = lastDate
    ? (() => {
        const d = new Date(lastDate)
        d.setDate(d.getDate() + parseInt(interval))
        return d
      })()
    : null

  const daysUntil = nextCheck
    ? Math.ceil((nextCheck.getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : null

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    await upsertMultipleSettings([
      { key: "ultimo_veraz", value: lastDate },
      { key: "veraz_interval_days", value: interval },
    ])
    setSaving(false)
    setSaved(true)
    router.refresh()
    setTimeout(() => setSaved(false), 2000)
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-serif text-lg font-semibold">Veraz</h3>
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

        {nextCheck && (
          <Card className={`p-4 ${daysUntil !== null && daysUntil <= 0 ? "border-income bg-income/5" : daysUntil !== null && daysUntil <= 14 ? "border-amber-300 bg-amber-50 dark:border-amber-800 dark:bg-amber-950" : ""}`}>
            <div className="flex items-center gap-3">
              <ShieldCheck className="h-5 w-5 text-muted-foreground" />
              <div>
                <p className="text-sm font-medium">
                  Proximo chequeo: {nextCheck.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" })}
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

      <Button onClick={handleSave} disabled={saving}>
        {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
        {saved ? "Guardado" : "Guardar cambios"}
      </Button>
    </div>
  )
}
