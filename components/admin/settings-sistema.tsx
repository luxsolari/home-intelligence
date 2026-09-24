"use client"

import { useState, useTransition } from "react"
import { useToast } from "@/hooks/use-toast"
import { upsertSetting, upsertGlobalSetting } from "@/lib/actions/settings"
import { HOUSEHOLD_NAME_KEY, TIMEZONE_KEY } from "@/lib/constants"
import { Input } from "@/components/ui/input"
import { Button } from "@/components/ui/button"
import { useRouter } from "next/navigation"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { Loader2, Settings2, Calculator, TrendingUp, Database, Zap } from "lucide-react"
import { SettingsProjections } from "@/components/configuracion/settings-projections"
import { SettingsRates } from "@/components/configuracion/settings-rates"
import { SettingsData } from "@/components/configuracion/settings-data"
import { SettingsTransacciones } from "@/components/admin/settings-transacciones"
import { COMMON_TIMEZONES } from "@/lib/timezones"
import { DEFAULT_TIMEZONE } from "@/lib/date-utils"
import type { LargeAmountWindow, WindowAvg } from "@/lib/large-amount-config"

const INTERVAL_OPTIONS = [
  { label: "Desactivado",               value: "0" },
  { label: "15 segundos",               value: "15000" },
  { label: "30 segundos (por defecto)", value: "30000" },
  { label: "1 minuto",                  value: "60000" },
  { label: "2 minutos",                 value: "120000" },
  { label: "5 minutos",                 value: "300000" },
] as const

const TABS = [
  { key: "sistema",         label: "General",        icon: Settings2  },
  { key: "projections",     label: "Proyecciones",   icon: Calculator },
  { key: "rates",           label: "Cotizaciones",   icon: TrendingUp },
  { key: "transacciones",   label: "Transacciones",  icon: Zap        },
  { key: "data",            label: "Datos",          icon: Database   },
] as const

type TabKey = (typeof TABS)[number]["key"]

interface SettingsSistemaProps {
  householdName: string | null
  householdTimezone: string | null
  currentInterval: string
  settings: Record<string, string>
  stats: Record<string, number>
  avgsByWindow: Record<LargeAmountWindow, WindowAvg>
}

export function SettingsSistema({ currentInterval, householdName, householdTimezone, settings, stats, avgsByWindow }: SettingsSistemaProps) {
  const [active, setActive] = useState<TabKey>("sistema")
  const [value, setValue] = useState(currentInterval)
  const [name, setName] = useState(householdName ?? "")
  const [savingName, setSavingName] = useState(false)
  const [timezone, setTimezone] = useState(householdTimezone ?? DEFAULT_TIMEZONE)
  const [savingTimezone, setSavingTimezone] = useState(false)
  const [pending, startTransition] = useTransition()
  const { toast } = useToast()
  const router = useRouter()

  const trimmedName = name.trim()
  // Clearing it is allowed and meaningful: getGlobalSetting maps an empty
  // value to null, so the sidebar falls back to the application's own name.
  const nameChanged = trimmedName !== (householdName ?? "")

  const handleSaveName = async () => {
    setSavingName(true)
    const result = await upsertGlobalSetting(HOUSEHOLD_NAME_KEY, trimmedName)
    setSavingName(false)

    if (!result.success) {
      toast({
        title: "Error al guardar",
        description: result.error ?? "No se pudo cambiar el nombre del hogar",
        variant: "destructive",
      })
      return
    }

    toast({
      title: trimmedName ? "Nombre actualizado" : "Nombre borrado",
      description: trimmedName
        ? undefined
        : "La barra lateral vuelve a mostrar el nombre de la aplicación.",
    })
    // The sidebar footer reads this in the dashboard layout, so the whole
    // server tree has to re-render for the change to show up there.
    router.refresh()
  }

  const handleTimezoneChange = async (next: string) => {
    const previous = timezone
    setTimezone(next)
    setSavingTimezone(true)
    // upsertGlobalSetting validates the value as a real IANA zone (TD-004), so
    // a bad one comes back as an error rather than being stored.
    const result = await upsertGlobalSetting(TIMEZONE_KEY, next)
    setSavingTimezone(false)

    if (!result.success) {
      setTimezone(previous)
      toast({
        title: "Error al guardar",
        description: result.error ?? "No se pudo cambiar la zona horaria",
        variant: "destructive",
      })
      return
    }

    toast({
      title: "Zona horaria actualizada",
      description: "Lo ya registrado no cambia: el historial queda como se guardó.",
    })
    // The dashboard layout reads the timezone server-side and feeds it to
    // TimezoneProvider, so the whole server tree has to re-render before dates
    // start formatting in the new zone.
    router.refresh()
  }

  const handleChange = (next: string) => {
    setValue(next)
    startTransition(async () => {
      const result = await upsertSetting("auto_refresh_interval", next)
      if (!result.success) {
        toast({ title: "Error al guardar", description: result.error, variant: "destructive" })
      }
    })
  }

  // The stored zone can be a valid IANA one that is not on the curated list —
  // TD-004 validates against Intl, not against COMMON_TIMEZONES, so the API
  // accepts any real zone. Without this the Select would render blank and the
  // admin could not see what is actually configured.
  const timezoneOptions = COMMON_TIMEZONES.some((tz) => tz.value === timezone)
    ? COMMON_TIMEZONES
    : [...COMMON_TIMEZONES, { value: timezone, label: `${timezone} (configurada fuera de la lista)` }]

  return (
    <div className="space-y-6">
      {/* Tabs */}
      <div className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((tab) => {
          const Icon = tab.icon
          const isActive = active === tab.key
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActive(tab.key)}
              className={`flex shrink-0 items-center gap-2 border-b-2 px-3 py-2 font-mono text-xs uppercase tracking-[0.12em] transition-colors ${
                isActive
                  ? "border-foreground font-medium text-foreground"
                  : "border-transparent text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {tab.label}
            </button>
          )
        })}
      </div>

      {/* Content */}
      {active === "sistema" && (
        <div className="space-y-6">
          <div>
            <h3 className="tri-section-heading mb-2">Nombre del hogar</h3>
            <p className="text-xs text-muted-foreground mb-3">
              Es el nombre que aparece al pie de la barra lateral. Si lo dejás vacío se muestra el
              nombre de la aplicación.
            </p>
            <div className="border p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Label htmlFor="household-name" className="text-sm">
                  Cómo se llama la casa
                </Label>
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  <Input
                    id="household-name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Casa Solari"
                    maxLength={80}
                    className="h-8 w-full text-sm sm:w-56"
                  />
                  <Button pending={savingName}
                    size="sm"
                    className="h-8 shrink-0"
                    onClick={handleSaveName}
                    disabled={savingName || !nameChanged}
                  >
                    {savingName ? <Loader2 className="h-3 w-3 animate-spin" /> : "Guardar"}
                  </Button>
                </div>
              </div>
            </div>
          </div>

          <div>
            <h3 className="tri-section-heading mb-2">Zona horaria del hogar</h3>
            <p className="text-xs text-muted-foreground mb-3">
              Define con qué día se registran las cotizaciones, los precios y las valuaciones
              diarias. Cambiarla no altera lo ya registrado: el historial queda como se guardó.
            </p>
            <div className="border p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Label htmlFor="household-timezone" className="text-sm">
                  Con qué día se registra
                </Label>
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  {savingTimezone && <Loader2 className="h-3 w-3 shrink-0 animate-spin text-muted-foreground" />}
                  <Select value={timezone} onValueChange={handleTimezoneChange} disabled={savingTimezone}>
                    <SelectTrigger id="household-timezone" className="h-8 w-full text-sm sm:w-56">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {timezoneOptions.map((tz) => (
                        <SelectItem key={tz.value} value={tz.value} className="text-sm">
                          {tz.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </div>

          <div>
            <h3 className="tri-section-heading mb-2">Actualización automática</h3>
            <p className="text-xs text-muted-foreground mb-3">
              Define cada cuánto tiempo se actualiza la información en pantalla para todos los usuarios conectados.
              La actualización se pausa automáticamente cuando la pestaña está en segundo plano.
            </p>
            <div className="border p-4">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <Label className="text-sm">Intervalo de actualización</Label>
                <div className="flex items-center gap-2">
                  {pending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
                  <Select value={value} onValueChange={handleChange}>
                    <SelectTrigger className="h-8 w-full text-sm sm:w-56">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {INTERVAL_OPTIONS.map((opt) => (
                        <SelectItem key={opt.value} value={opt.value} className="text-sm">
                          {opt.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
      {active === "projections"   && <SettingsProjections settings={settings} />}
      {active === "rates"         && <SettingsRates settings={settings} />}
      {active === "transacciones" && <SettingsTransacciones settings={settings} avgsByWindow={avgsByWindow} />}
      {active === "data"          && <SettingsData stats={stats} isAdmin={true} />}
    </div>
  )
}
