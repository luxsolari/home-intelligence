"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/choice-controls"
import { upsertMultipleSettings } from "@/lib/actions/settings"
import { Loader2, Save, ShieldCheck, CreditCard, TrendingDown, RefreshCw, RotateCcw } from "lucide-react"
import { useRouter } from "next/navigation"
import { LoadingOverlay } from "@/components/ui/loading-overlay"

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
