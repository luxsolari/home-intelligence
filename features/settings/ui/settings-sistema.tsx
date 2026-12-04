"use client"

import { useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  CreditCard,
  Database,
  Download,
  FileText,
  Loader2,
  RotateCcw,
  Save,
  Settings2,
  Tag,
  Trash2,
  TrendingUp,
  WalletCards,
  XCircle,
  Zap,
} from "lucide-react"
import { Button, LoadingOverlay, Label, Input } from "@/components/ui/form-basics"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { Badge, Card } from "@/components/ui/display"
import { clearDataCategory, getClearCategoryImpact, type ClearCategory, upsertGlobalSetting, upsertSetting } from "@/features/settings/actions"
import { SettingsProjections, SettingsRates } from "@/features/settings/ui/settings-finance"
import {
  COMMON_TIMEZONES, HOUSEHOLD_NAME_KEY, TIMEZONE_KEY,
  LARGE_AMOUNT_WINDOWS, LARGE_AMOUNT_MULTIPLIERS, LARGE_AMOUNT_MIN_COUNT,
  isDemoMode, type LargeAmountWindow, type LargeAmountMultiplier, type WindowAvg,
} from "@/lib/constants"
import { DEFAULT_TIMEZONE } from "@/lib/date-utils"
import { toast } from "@/lib/toast"
import { getSeverityBadgeStyle } from "@/lib/utils"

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
    // TimePreferencesProvider, so the whole server tree has to re-render before dates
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

  // Show stored IANA zones even if absent from the suggested list.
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

interface SettingsTransaccionesProps {
  settings: Record<string, string>
  avgsByWindow: Record<LargeAmountWindow, WindowAvg>
}

const DEFAULT_MULTIPLIER: LargeAmountMultiplier = 3
const DEFAULT_WINDOW: LargeAmountWindow = 6
const FALLBACK = 100000

const WINDOW_LABELS: Record<LargeAmountWindow, string> = {
  3: "Últimos 3 meses",
  6: "Últimos 6 meses",
  12: "Último año",
}

const MULTIPLIER_LABELS: Record<LargeAmountMultiplier, string> = {
  2: "2× el promedio",
  3: "3× el promedio",
  5: "5× el promedio",
}

function formatARS(n: number) {
  return new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(n)
}

function SettingsTransacciones({ settings, avgsByWindow }: SettingsTransaccionesProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)

  const [multiplier, setMultiplier] = useState<LargeAmountMultiplier>(
    (Number(settings.large_amount_multiplier) as LargeAmountMultiplier) || DEFAULT_MULTIPLIER,
  )
  const [windowMonths, setWindowMonths] = useState<LargeAmountWindow>(
    (Number(settings.large_amount_window_months) as LargeAmountWindow) || DEFAULT_WINDOW,
  )

  const { avg, count } = avgsByWindow[windowMonths] ?? { avg: FALLBACK, count: 0 }
  const hasEnoughData = count >= LARGE_AMOUNT_MIN_COUNT
  const computedThreshold = hasEnoughData ? Math.round(avg * multiplier) : FALLBACK

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    await Promise.all([
      upsertGlobalSetting("large_amount_multiplier", String(multiplier)),
      upsertGlobalSetting("large_amount_window_months", String(windowMonths)),
    ])
    setSaving(false)
    setSaved(true)
    router.refresh()
    setTimeout(() => setSaved(false), 2000)
  }

  const handleReset = async () => {
    setSaving(true)
    setMultiplier(DEFAULT_MULTIPLIER)
    setWindowMonths(DEFAULT_WINDOW)
    await Promise.all([
      upsertGlobalSetting("large_amount_multiplier", String(DEFAULT_MULTIPLIER)),
      upsertGlobalSetting("large_amount_window_months", String(DEFAULT_WINDOW)),
    ])
    setSaving(false)
    router.refresh()
  }

  return (
    <div className="space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="tri-section-heading mb-2">Monto Grande (Badge Automático)</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Las transacciones que superen el umbral calculado mostrarán un badge &quot;💰 Monto Grande&quot;.
          El umbral se recalcula en base al promedio global de gastos y aplica para todos los usuarios.
        </p>
      </div>

      <div className="border p-4 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="window-months">Ventana de cálculo</Label>
            <Select
              value={String(windowMonths)}
              onValueChange={(v) => setWindowMonths(Number(v) as LargeAmountWindow)}
            >
              <SelectTrigger id="window-months">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LARGE_AMOUNT_WINDOWS.map((w) => (
                  <SelectItem key={w} value={String(w)}>{WINDOW_LABELS[w]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">Período histórico para calcular el promedio</p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="multiplier">Multiplicador</Label>
            <Select
              value={String(multiplier)}
              onValueChange={(v) => setMultiplier(Number(v) as LargeAmountMultiplier)}
            >
              <SelectTrigger id="multiplier">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LARGE_AMOUNT_MULTIPLIERS.map((m) => (
                  <SelectItem key={m} value={String(m)}>{MULTIPLIER_LABELS[m]}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-xs text-muted-foreground">
              Un gasto es &quot;grande&quot; cuando supera este múltiplo del promedio
            </p>
          </div>
        </div>

        <div className={`flex items-start gap-3 border px-4 py-3 ${hasEnoughData ? "" : "border-dashed"}`}>
          <TrendingUp className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
          <div>
            <p className="text-sm font-medium">Umbral calculado: {formatARS(computedThreshold)}</p>
            {hasEnoughData ? (
              <p className="text-xs text-muted-foreground">
                Promedio de {count} gastos ({WINDOW_LABELS[windowMonths].toLowerCase()}) × {multiplier} = {formatARS(computedThreshold)}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Datos insuficientes ({count} gastos, se necesitan {LARGE_AMOUNT_MIN_COUNT}) — usando valor de reserva
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Button pending={saving} size="sm" onClick={handleSave} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saved ? "Guardado" : "Guardar"}
        </Button>
        <Button pending={saving} size="sm" variant="outline" onClick={handleReset} disabled={saving}>
          <RotateCcw className="mr-2 h-4 w-4" />
          Restaurar
        </Button>
      </div>
    </div>
  )
}

interface SettingsDataProps {
  stats: Record<string, number>
  isAdmin?: boolean
}

const STAT_ITEMS = [
  { key: "transactions",  label: "Transacciones", icon: FileText   },
  { key: "categories",    label: "Categorías",    icon: Tag        },
  { key: "subscriptions", label: "Suscripciones", icon: CreditCard },
  { key: "exchange_rates",label: "Cotizaciones",  icon: TrendingUp },
  { key: "accounts",      label: "Cuentas",       icon: WalletCards},
]

const EXPORTS = [
  {
    type: "transactions",
    label: "Transacciones",
    description: "Todas las transacciones con categoría, cuenta y montos en ARS/USD",
  },
  {
    type: "accounts",
    label: "Cuentas",
    description: "Nombre, tipo, moneda, saldo inicial y estado de cada cuenta",
  },
  {
    type: "categories",
    label: "Categorías",
    description: "Catálogo completo de categorías con tipo, color e ícono",
  },
]

function HealthIndicator({
  ok,
  label,
  detail,
}: { ok: boolean; label: string; detail: string }) {
  return (
    <div className="flex items-start gap-3 border px-4 py-3">
      {ok
        ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
        : <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-foreground" />
      }
      <div className="min-w-0">
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{detail}</p>
      </div>
      {!ok && (
        <Badge variant="outline" className={`ml-auto shrink-0 ${getSeverityBadgeStyle("warning")}`}>
          Revisar
        </Badge>
      )}
    </div>
  )
}

export function SettingsData({ stats, isAdmin = false }: SettingsDataProps) {
  const router = useRouter()
  const [exporting, setExporting] = useState<string | null>(null)
  const [clearing, setClearing] = useState(false)
  const [confirmText, setConfirmText] = useState("")
  const [dialogOpen, setDialogOpen] = useState(false)
  const [selectedCategory, setSelectedCategory] = useState<ClearCategory | null>(null)
  const [impact, setImpact] = useState<{ count: number; linkedTransactions?: number } | null>(null)
  const [previewing, setPreviewing] = useState(false)

  const handleExport = async (type: string) => {
    setExporting(type)
    try {
      const res = await fetch(`/api/export?type=${type}`)
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        toast({ title: "Error al exportar", variant: "destructive", description: body?.error ?? `HTTP ${res.status}` })
        return
      }
      const blob = await res.blob()
      const url = URL.createObjectURL(blob)
      const a = document.createElement("a")
      a.href = url
      const date = new Date().toISOString().slice(0, 10)
      a.download = `home-intelligence-${type}-${date}.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch {
      toast({ title: "Error al exportar", variant: "destructive", description: "No se pudo conectar con el servidor" })
    } finally {
      setExporting(null)
    }
  }

  const handleClear = async () => {
    if (confirmText !== "CONFIRMAR" || !selectedCategory || !impact) return
    setClearing(true)
    const result = await clearDataCategory(selectedCategory)
    if (!result.success) {
      toast({ title: "Error al limpiar datos", variant: "destructive", description: result.error })
    } else {
      setDialogOpen(false)
      setConfirmText("")
      setSelectedCategory(null)
      setImpact(null)
      router.refresh()
    }
    setClearing(false)
  }

  const openClear = async (category: ClearCategory) => {
    if (previewing) return
    setPreviewing(true)
    const result = await getClearCategoryImpact(category)
    setPreviewing(false)
    if (!result.success || result.count === undefined) {
      toast({ title: "No se pudo consultar el impacto", description: result.error, variant: "destructive" })
      return
    }
    setSelectedCategory(category)
    setImpact({ count: result.count, linkedTransactions: result.linkedTransactions })
    setDialogOpen(true)
  }

  const nullCatCount    = stats.null_category_transactions ?? 0
  const inactiveAccCount = stats.inactive_accounts ?? 0

  return (
    <div className="space-y-8">
      {/* Stats */}
      <div>
        <h3 className="tri-section-heading mb-3">Resumen</h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {STAT_ITEMS.map((item) => {
            const Icon = item.icon
            return (
              <Card key={item.key} className="flex flex-col items-center gap-2 p-4">
                <Icon className="h-5 w-5 text-muted-foreground" />
                <span className="font-mono text-2xl font-bold">
                  {(stats[item.key] ?? 0).toLocaleString("es-AR")}
                </span>
                <span className="text-xs text-muted-foreground">{item.label}</span>
              </Card>
            )
          })}
        </div>
      </div>

      {/* Data health */}
      <div>
        <h3 className="tri-section-heading mb-3">Salud de datos</h3>
        <div className="space-y-2">
          <HealthIndicator
            ok={nullCatCount === 0}
            label="Transacciones sin categoría"
            detail={
              nullCatCount === 0
                ? "Todas las transacciones tienen categoría asignada"
                : `${nullCatCount.toLocaleString("es-AR")} transacción${nullCatCount !== 1 ? "es" : ""} sin categoría`
            }
          />
          <HealthIndicator
            ok={inactiveAccCount === 0}
            label="Cuentas inactivas"
            detail={
              inactiveAccCount === 0
                ? "Todas las cuentas están activas"
                : `${inactiveAccCount} cuenta${inactiveAccCount !== 1 ? "s" : ""} marcada${inactiveAccCount !== 1 ? "s" : ""} como inactiva${inactiveAccCount !== 1 ? "s" : ""}`
            }
          />
        </div>
      </div>

      {/* Export — admin only */}
      {isAdmin && (
        <div>
          <h3 className="tri-section-heading mb-3">Exportar datos</h3>
          <div className="space-y-2">
            {EXPORTS.map(({ type, label, description }) => (
              <div key={type} className="flex items-center justify-between border px-4 py-3">
                <div className="min-w-0 pr-4">
                  <p className="text-sm font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">{description}</p>
                </div>
                <Button pending={exporting === type}
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  disabled={exporting !== null}
                  onClick={() => handleExport(type)}
                >
                  {exporting === type
                    ? <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    : <Download className="mr-2 h-4 w-4" />
                  }
                  Exportar CSV
                </Button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Danger zone — admin only */}
      {isAdmin && (
        <div>
          <h3 className="tri-section-heading mb-3 text-destructive">Zona peligrosa</h3>
          <p className="mb-3 text-xs text-muted-foreground">Elegí una categoría. La eliminación es permanente; el historial de auditoría y la configuración se conservan.</p>
          <div className="space-y-2">
            {([
              { key: "transactions", label: "Transacciones", detail: "Se conservan los saldos iniciales de las cuentas." },
              { key: "accounts", label: "Cuentas", detail: "También se borran sus movimientos y datos de inversión vinculados." },
              { key: "exchange_rates", label: "Cotizaciones", detail: "Se borran las cotizaciones registradas." },
              { key: "subscriptions", label: "Suscripciones", detail: "Se borran las suscripciones registradas." },
            ] as const).filter(({ key }) => key !== "accounts" || !isDemoMode()).map(({ key, label, detail }) => (
              <div key={key} className="flex items-center justify-between gap-3 border border-destructive/30 bg-destructive/5 px-4 py-3">
                <div><p className="text-sm font-medium">{label} ({stats[key] ?? 0})</p><p className="text-xs text-muted-foreground">{detail}</p></div>
                <Button variant="destructive" size="sm" className="shrink-0" disabled={previewing} onClick={() => openClear(key)}>
                  <Trash2 className="mr-2 h-4 w-4" />Eliminar
                </Button>
              </div>
            ))}
              <Dialog open={dialogOpen} onOpenChange={(open) => { if (!clearing) { setDialogOpen(open); if (!open) { setConfirmText(""); setSelectedCategory(null); setImpact(null) } } }}>
                <DialogContent>
                  <DialogHeader>
                    <DialogTitle className="flex items-center gap-2">
                      <XCircle className="h-5 w-5 text-destructive" />
                      Eliminar {selectedCategory === "accounts" ? "cuentas" : selectedCategory === "transactions" ? "transacciones" : selectedCategory === "exchange_rates" ? "cotizaciones" : "suscripciones"}
                    </DialogTitle>
                    <DialogDescription>
                      Esta acción borrará permanentemente aproximadamente {impact?.count ?? 0} registros de la categoría elegida.
                      {selectedCategory === "accounts" && ` También se borrarán aproximadamente ${impact?.linkedTransactions ?? 0} movimientos vinculados, los saldos iniciales y los datos de inversión dependientes.`}
                      {" "}El historial de auditoría permanece.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="space-y-2">
                    <p className="text-sm font-medium">Escribí CONFIRMAR para continuar:</p>
                    <Input
                      value={confirmText}
                      onChange={(e) => setConfirmText(e.target.value)}
                      placeholder="CONFIRMAR"
                    />
                  </div>
                  <DialogFooter>
                    <Button
                      variant="outline"
                      onClick={() => { setDialogOpen(false); setConfirmText(""); setSelectedCategory(null); setImpact(null) }}
                    >
                      Cancelar
                    </Button>
                    <Button pending={clearing}
                      variant="destructive"
                      onClick={handleClear}
                      disabled={confirmText !== "CONFIRMAR" || clearing || !impact}
                    >
                      {clearing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Eliminar categoría
                    </Button>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
          </div>
        </div>
      )}
    </div>
  )
}
