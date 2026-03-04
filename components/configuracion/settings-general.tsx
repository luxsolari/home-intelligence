"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { upsertMultipleSettings } from "@/lib/actions/settings"
import { Loader2, RotateCcw, Save } from "lucide-react"
import { useRouter } from "next/navigation"

interface SettingsGeneralProps {
  settings: Record<string, string>
}

const DEFAULT_APP_NAME = "GasFin"
const DEFAULT_CURRENCY = "ARS"
const DEFAULT_SHEETS_URL = ""

export function SettingsGeneral({ settings }: SettingsGeneralProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [appName, setAppName] = useState(settings.app_name || DEFAULT_APP_NAME)
  const [currency, setCurrency] = useState(settings.default_currency || DEFAULT_CURRENCY)
  const [sheetsUrl, setSheetsUrl] = useState(settings.google_sheets_url || DEFAULT_SHEETS_URL)

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    await upsertMultipleSettings([
      { key: "app_name", value: appName },
      { key: "default_currency", value: currency },
      { key: "google_sheets_url", value: sheetsUrl },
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
    setAppName(DEFAULT_APP_NAME)
    setCurrency(DEFAULT_CURRENCY)
    setSheetsUrl(DEFAULT_SHEETS_URL)
    await upsertMultipleSettings([
      { key: "app_name", value: DEFAULT_APP_NAME },
      { key: "default_currency", value: DEFAULT_CURRENCY },
      { key: "google_sheets_url", value: DEFAULT_SHEETS_URL },
    ])
    setSaving(false)
    setResetDone(true)
    router.refresh()
    setTimeout(() => setResetDone(false), 2000)
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-serif text-lg font-semibold">General</h3>
        <p className="text-sm text-muted-foreground">Preferencias generales de la aplicacion</p>
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="app-name">Nombre de la app</Label>
          <Input
            id="app-name"
            value={appName}
            onChange={(e) => setAppName(e.target.value)}
            placeholder="GasFin"
          />
          <p className="text-xs text-muted-foreground">Se muestra en el sidebar y titulo del navegador</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="currency">Moneda principal</Label>
          <Select value={currency} onValueChange={setCurrency}>
            <SelectTrigger id="currency">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ARS">ARS - Peso Argentino</SelectItem>
              <SelectItem value="USD">USD - Dolar Estadounidense</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Moneda por defecto para nuevas transacciones y balances</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="sheets-url">Google Sheets URL</Label>
          <Input
            id="sheets-url"
            value={sheetsUrl}
            onChange={(e) => setSheetsUrl(e.target.value)}
            placeholder="https://docs.google.com/spreadsheets/d/..."
          />
          <p className="text-xs text-muted-foreground">URL de tu libro de gastos. Se usa como valor por defecto en el importador.</p>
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
