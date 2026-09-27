"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { Loader2, RotateCcw, Save, ShieldCheck, CreditCard, TrendingDown, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Card } from "@/components/ui/display"
import { Switch } from "@/components/ui/choice-controls"
import { Input } from "@/components/ui/text-fields"
import { Label } from "@/components/ui/choice-controls"
import { LoadingOverlay } from "@/components/ui/button"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/pickers"
import { upsertMultipleSettings } from "@/features/settings/actions"
import { addDaysToDateTime, combineDateOnlyAndTimeToISOString, daysUntilDateTime, normalizeDateOnly } from "@/lib/date-utils"
import { formatDateCompactAR } from "@/lib/utils"

// Veraz schedule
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

// Notification preferences
interface SettingsNotificationsProps {
  settings: Record<string, string>
}

const NOTIFICATION_TYPES = [
  {
    key: "notify_veraz",
    label: "Veraz proximo/vencido",
    description: "Alerta cuando se acerca tu chequeo gratuito de Veraz",
    icon: ShieldCheck,
  },
  {
    key: "notify_subscriptions",
    label: "Suscripciones por renovar",
    description: "Alerta antes de que se renueven tus suscripciones",
    icon: CreditCard,
  },
  {
    key: "notify_rates",
    label: "Cotizaciones desactualizadas",
    description: "Alerta cuando las cotizaciones tienen mas de 2 dias sin actualizar",
    icon: RefreshCw,
  },
  {
    key: "notify_balance",
    label: "Balance mensual negativo",
    description: "Alerta cuando gastas mas de lo que ingresas",
    icon: TrendingDown,
  },
]

const DEFAULT_BALANCE_THRESHOLD = "0"
const DEFAULT_SUBSCRIPTION_ALERT_DAYS = "7"

export function SettingsNotifications({ settings }: SettingsNotificationsProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)

  const [toggles, setToggles] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {}
    NOTIFICATION_TYPES.forEach((nt) => {
      initial[nt.key] = settings[nt.key] !== "false"
    })
    return initial
  })

  const [balanceThreshold, setBalanceThreshold] = useState(settings.balance_alert_threshold || DEFAULT_BALANCE_THRESHOLD)
  const [subDays, setSubDays] = useState(settings.subscription_alert_days || DEFAULT_SUBSCRIPTION_ALERT_DAYS)

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    const entries = [
      ...Object.entries(toggles).map(([key, value]) => ({ key, value: value ? "true" : "false" })),
      { key: "balance_alert_threshold", value: balanceThreshold },
      { key: "subscription_alert_days", value: subDays },
    ]
    await upsertMultipleSettings(entries)
    setSaving(false)
    setSaved(true)
    router.refresh()
    setTimeout(() => setSaved(false), 2000)
  }

  const handleResetDefaults = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    const defaultToggles = NOTIFICATION_TYPES.reduce<Record<string, boolean>>((acc, nt) => {
      acc[nt.key] = true
      return acc
    }, {})
    setToggles(defaultToggles)
    setBalanceThreshold(DEFAULT_BALANCE_THRESHOLD)
    setSubDays(DEFAULT_SUBSCRIPTION_ALERT_DAYS)
    const entries = [
      ...Object.entries(defaultToggles).map(([key, value]) => ({ key, value: value ? "true" : "false" })),
      { key: "balance_alert_threshold", value: DEFAULT_BALANCE_THRESHOLD },
      { key: "subscription_alert_days", value: DEFAULT_SUBSCRIPTION_ALERT_DAYS },
    ]
    await upsertMultipleSettings(entries)
    setSaving(false)
    setResetDone(true)
    router.refresh()
    setTimeout(() => setResetDone(false), 2000)
  }

  return (
    <div className="space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="font-display text-lg font-semibold">Notificaciones</h3>
        <p className="text-sm text-muted-foreground">Configura que alertas recibir en la campana de notificaciones</p>
      </div>

      <div className="space-y-1">
        {NOTIFICATION_TYPES.map((nt) => {
          const Icon = nt.icon
          return (
            <div key={nt.key} className="flex items-center justify-between border px-4 py-3">
              <div className="flex items-center gap-3">
                <Icon className="h-4 w-4 text-muted-foreground" />
                <div>
                  <p className="text-sm font-medium">{nt.label}</p>
                  <p className="text-xs text-muted-foreground">{nt.description}</p>
                </div>
              </div>
              <Switch
                checked={toggles[nt.key]}
                onCheckedChange={(checked) => setToggles((prev) => ({ ...prev, [nt.key]: checked }))}
              />
            </div>
          )
        })}
      </div>

      <div className="space-y-4 border bg-muted/30 p-4">
        <h4 className="tri-subheading">Umbrales</h4>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="balance-threshold">Umbral de balance negativo (ARS)</Label>
            <Input
              id="balance-threshold"
              type="number"
              value={balanceThreshold}
              onChange={(e) => setBalanceThreshold(e.target.value)}
              placeholder="0"
            />
            <p className="text-xs text-muted-foreground">Alerta cuando el balance baje de este monto. 0 = cualquier negativo.</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="sub-days">Dias de anticipacion (suscripciones)</Label>
            <Input
              id="sub-days"
              type="number"
              value={subDays}
              onChange={(e) => setSubDays(e.target.value)}
              placeholder="7"
            />
            <p className="text-xs text-muted-foreground">Cuantos dias antes alertar sobre renovaciones</p>
          </div>
        </div>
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
