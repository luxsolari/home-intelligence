"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { upsertMultipleSettings } from "@/lib/actions/settings"
import { DEFAULT_TIMEZONE } from "@/components/providers/timezone-context"
import { Loader2, RotateCcw, Save } from "lucide-react"
import { useRouter } from "next/navigation"
import { LoadingOverlay } from "@/components/ui/loading-overlay"

interface SettingsGeneralProps {
  settings: Record<string, string>
}

const DEFAULT_CURRENCY = "ARS"
const DEFAULT_LANGUAGE = "es"
const DEFAULT_DATE_FORMAT = "DD/MM/YYYY"
const DEFAULT_WEEK_START = "Monday"
const DEFAULT_TIME_FORMAT = "24h"
const DEFAULT_FISCAL_YEAR_START = "1"

const COMMON_TIMEZONES = [
  { value: "America/Argentina/Buenos_Aires", label: "Argentina (ART, UTC-3)" },
  { value: "America/Montevideo", label: "Uruguay (UYT, UTC-3)" },
  { value: "America/Sao_Paulo", label: "Brasil - São Paulo (BRT, UTC-3)" },
  { value: "America/Santiago", label: "Chile (CLT, UTC-3/-4)" },
  { value: "America/Bogota", label: "Colombia (COT, UTC-5)" },
  { value: "America/Lima", label: "Perú (PET, UTC-5)" },
  { value: "America/Mexico_City", label: "México (CST, UTC-6)" },
  { value: "America/New_York", label: "EE.UU. - Este (ET, UTC-5/-4)" },
  { value: "America/Chicago", label: "EE.UU. - Central (CT, UTC-6/-5)" },
  { value: "America/Los_Angeles", label: "EE.UU. - Pacífico (PT, UTC-8/-7)" },
  { value: "Europe/Madrid", label: "España (CET, UTC+1/+2)" },
  { value: "Europe/London", label: "Reino Unido (GMT/BST, UTC+0/+1)" },
  { value: "UTC", label: "UTC (UTC+0)" },
]

export function SettingsGeneral({ settings }: SettingsGeneralProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [currency, setCurrency] = useState(settings.default_currency || DEFAULT_CURRENCY)
  const [language, setLanguage] = useState(settings.language || DEFAULT_LANGUAGE)
  const [dateFormat, setDateFormat] = useState(settings.date_format || DEFAULT_DATE_FORMAT)
  const [weekStart, setWeekStart] = useState(settings.week_start || DEFAULT_WEEK_START)
  const [timeFormat, setTimeFormat] = useState(settings.time_format || DEFAULT_TIME_FORMAT)
  const [fiscalYearStart, setFiscalYearStart] = useState(settings.fiscal_year_start || DEFAULT_FISCAL_YEAR_START)
  const [timezone, setTimezone] = useState(settings.user_timezone || DEFAULT_TIMEZONE)

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    await upsertMultipleSettings([
      { key: "default_currency", value: currency },
      { key: "language", value: language },
      { key: "date_format", value: dateFormat },
      { key: "week_start", value: weekStart },
      { key: "time_format", value: timeFormat },
      { key: "fiscal_year_start", value: fiscalYearStart },
      { key: "user_timezone", value: timezone },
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
    setCurrency(DEFAULT_CURRENCY)
    setLanguage(DEFAULT_LANGUAGE)
    setDateFormat(DEFAULT_DATE_FORMAT)
    setWeekStart(DEFAULT_WEEK_START)
    setTimeFormat(DEFAULT_TIME_FORMAT)
    setFiscalYearStart(DEFAULT_FISCAL_YEAR_START)
    setTimezone(DEFAULT_TIMEZONE)
    await upsertMultipleSettings([
      { key: "default_currency", value: DEFAULT_CURRENCY },
      { key: "language", value: DEFAULT_LANGUAGE },
      { key: "date_format", value: DEFAULT_DATE_FORMAT },
      { key: "week_start", value: DEFAULT_WEEK_START },
      { key: "time_format", value: DEFAULT_TIME_FORMAT },
      { key: "fiscal_year_start", value: DEFAULT_FISCAL_YEAR_START },
      { key: "user_timezone", value: DEFAULT_TIMEZONE },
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
        <h3 className="font-serif text-lg font-semibold">General</h3>
        <p className="text-sm text-muted-foreground">Preferencias generales de la aplicacion</p>
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="language">Idioma</Label>
          <Select value={language} onValueChange={setLanguage}>
            <SelectTrigger id="language">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="es">Español</SelectItem>
              <SelectItem value="en">English</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Idioma de la interfaz de usuario</p>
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
          <Label htmlFor="date-format">Formato de fecha</Label>
          <Select value={dateFormat} onValueChange={setDateFormat}>
            <SelectTrigger id="date-format">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="DD/MM/YYYY">DD/MM/YYYY</SelectItem>
              <SelectItem value="MM/DD/YYYY">MM/DD/YYYY</SelectItem>
              <SelectItem value="YYYY-MM-DD">YYYY-MM-DD</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Formato para mostrar fechas en toda la aplicación</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="week-start">Primer día de la semana</Label>
          <Select value={weekStart} onValueChange={setWeekStart}>
            <SelectTrigger id="week-start">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="Monday">Lunes</SelectItem>
              <SelectItem value="Sunday">Domingo</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Día inicial para calendarios y vistas semanales</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="time-format">Formato de hora</Label>
          <Select value={timeFormat} onValueChange={setTimeFormat}>
            <SelectTrigger id="time-format">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="24h">24 horas</SelectItem>
              <SelectItem value="12h">12 horas (AM/PM)</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Formato para mostrar la hora</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="fiscal-year">Inicio del año fiscal</Label>
          <Select value={fiscalYearStart} onValueChange={setFiscalYearStart}>
            <SelectTrigger id="fiscal-year">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">Enero</SelectItem>
              <SelectItem value="2">Febrero</SelectItem>
              <SelectItem value="3">Marzo</SelectItem>
              <SelectItem value="4">Abril</SelectItem>
              <SelectItem value="5">Mayo</SelectItem>
              <SelectItem value="6">Junio</SelectItem>
              <SelectItem value="7">Julio</SelectItem>
              <SelectItem value="8">Agosto</SelectItem>
              <SelectItem value="9">Septiembre</SelectItem>
              <SelectItem value="10">Octubre</SelectItem>
              <SelectItem value="11">Noviembre</SelectItem>
              <SelectItem value="12">Diciembre</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">Mes de inicio para los reportes de año fiscal</p>
        </div>

        <div className="space-y-2">
          <Label htmlFor="timezone">Zona horaria</Label>
          <Select value={timezone} onValueChange={setTimezone}>
            <SelectTrigger id="timezone">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {COMMON_TIMEZONES.map((tz) => (
                <SelectItem key={tz.value} value={tz.value}>
                  {tz.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Usada para mostrar fechas y horas correctamente, y para registrar la hora exacta de nuevas transacciones.
          </p>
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
