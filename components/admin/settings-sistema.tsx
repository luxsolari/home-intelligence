"use client"

import { useState, useTransition } from "react"
import { useToast } from "@/hooks/use-toast"
import { upsertSetting } from "@/lib/actions/settings"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Label } from "@/components/ui/label"
import { Loader2, Settings2, Calculator, TrendingUp, Database, Zap } from "lucide-react"
import { SettingsProjections } from "@/components/configuracion/settings-projections"
import { SettingsRates } from "@/components/configuracion/settings-rates"
import { SettingsData } from "@/components/configuracion/settings-data"
import { SettingsTransacciones } from "@/components/admin/settings-transacciones"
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
  currentInterval: string
  settings: Record<string, string>
  stats: Record<string, number>
  avgsByWindow: Record<LargeAmountWindow, WindowAvg>
}

export function SettingsSistema({ currentInterval, settings, stats, avgsByWindow }: SettingsSistemaProps) {
  const [active, setActive] = useState<TabKey>("sistema")
  const [value, setValue] = useState(currentInterval)
  const [pending, startTransition] = useTransition()
  const { toast } = useToast()

  const handleChange = (next: string) => {
    setValue(next)
    startTransition(async () => {
      const result = await upsertSetting("auto_refresh_interval", next)
      if (!result.success) {
        toast({ title: "Error al guardar", description: result.error, variant: "destructive" })
      }
    })
  }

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
