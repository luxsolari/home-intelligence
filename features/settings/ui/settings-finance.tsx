"use client"

import { useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import { AlertCircle, ExternalLink, Loader2, Plus, RotateCcw, Save, Trash2 } from "lucide-react"
import { Button, LoadingOverlay, Label, Input } from "@/components/ui/form-basics"
import { Switch, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import { upsertMultipleGlobalSettings, upsertMultipleSettings } from "@/features/settings/actions"
import {
  DEFAULT_MARKET_HISTORY_RETENTION_DAYS,
  MARKET_HISTORY_RETENTION_KEY,
  MARKET_HISTORY_RETENTION_OPTIONS,
  normalizeMarketHistoryRetentionDays,
} from "@/features/market/retention"

interface SettingsProjectionsProps {
  settings: Record<string, string>
}

type ProjectionModel = "prorated_current" | "actual_to_date" | "last_month"
type ProjectionSensitivity = "conservative" | "normal" | "aggressive"

const DEFAULT_PROJECTION_MODEL: ProjectionModel = "prorated_current"
const DEFAULT_INCLUDE_TRANSFERS = true
const DEFAULT_INCLUDE_SCHEDULED_EXPENSES = true
const DEFAULT_PROJECTION_SENSITIVITY: ProjectionSensitivity = "normal"

function getProjectionHelp(model: ProjectionModel): string {
  if (model === "prorated_current") {
    return "Extrapolación mensual combina la referencia del mes anterior con el ritmo del mes en curso: al inicio pesa más el histórico y luego converge al comportamiento actual."
  }
  if (model === "actual_to_date") {
    return "Sin proyección: Ahorro estimado y Gasto estimado muestran el valor acumulado a la fecha, sin proyectar el resto del mes."
  }
  return "Toma los ingresos y gastos del mes anterior como estimación de cierre."
}

export function SettingsProjections({ settings }: SettingsProjectionsProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [projectionModel, setProjectionModel] = useState<ProjectionModel>(
    settings.projection_model === "actual_to_date" ||
      settings.projection_model === "last_month" ||
      settings.projection_model === "prorated_current"
      ? settings.projection_model
      : DEFAULT_PROJECTION_MODEL,
  )
  const [includeTransfers, setIncludeTransfers] = useState(settings.projection_include_transfers !== "false")
  const [includeScheduledExpenses, setIncludeScheduledExpenses] = useState(
    settings.projection_include_scheduled_expenses !== "false",
  )
  const [projectionSensitivity, setProjectionSensitivity] = useState<ProjectionSensitivity>(
    settings.projection_sensitivity === "conservative" ||
      settings.projection_sensitivity === "aggressive" ||
      settings.projection_sensitivity === "normal"
      ? settings.projection_sensitivity
      : DEFAULT_PROJECTION_SENSITIVITY,
  )

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    setSaveError(null)
    try {
      const result = await upsertMultipleGlobalSettings([
        { key: "projection_model", value: projectionModel },
        { key: "projection_include_transfers", value: includeTransfers ? "true" : "false" },
        { key: "projection_include_scheduled_expenses", value: includeScheduledExpenses ? "true" : "false" },
        { key: "projection_sensitivity", value: projectionSensitivity },
      ])

      if (!result.success) {
        setSaveError(result.error || "No se pudieron guardar los cambios")
        return
      }

      setSaved(true)
      router.refresh()
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setSaveError("Ocurrió un error inesperado al guardar")
    } finally {
      setSaving(false)
    }
  }

  const handleResetDefaults = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    setSaveError(null)
    try {
      const result = await upsertMultipleGlobalSettings([
        { key: "projection_model", value: DEFAULT_PROJECTION_MODEL },
        { key: "projection_include_transfers", value: DEFAULT_INCLUDE_TRANSFERS ? "true" : "false" },
        {
          key: "projection_include_scheduled_expenses",
          value: DEFAULT_INCLUDE_SCHEDULED_EXPENSES ? "true" : "false",
        },
        { key: "projection_sensitivity", value: DEFAULT_PROJECTION_SENSITIVITY },
      ])

      if (!result.success) {
        setSaveError(result.error || "No se pudieron restaurar los valores")
        return
      }

      setProjectionModel(DEFAULT_PROJECTION_MODEL)
      setIncludeTransfers(DEFAULT_INCLUDE_TRANSFERS)
      setIncludeScheduledExpenses(DEFAULT_INCLUDE_SCHEDULED_EXPENSES)
      setProjectionSensitivity(DEFAULT_PROJECTION_SENSITIVITY)
      setResetDone(true)
      router.refresh()
      setTimeout(() => setResetDone(false), 2000)
    } catch {
      setSaveError("Ocurrió un error inesperado al restaurar")
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="space-y-6">
      <LoadingOverlay active={saving} />
      <div>
        <h3 className="font-display text-lg font-semibold">Proyecciones</h3>
        <p className="text-sm text-muted-foreground">
          Valores predeterminados del hogar para Ahorro estimado y Gasto estimado en el resumen.
        </p>
      </div>

      <div className="border border-border bg-muted/30 p-4">
        <p className="text-sm font-medium">Supuestos de cálculo</p>
        <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-muted-foreground">
          <li>Ahorro estimado y Gasto estimado usan el mismo modelo, sensibilidad y transferencias: son dos vistas (ahorro vs. gasto) de una única proyección, no configuraciones independientes.</li>
          <li>La sensibilidad solo afecta el modelo <strong>Extrapolación mensual</strong>.</li>
          <li>Las transferencias a reservas <strong>nunca</strong> se incluyen en las proyecciones, incluso cuando el toggle está activado (son dinero que se está guardando).</li>
          <li>Cuando “Incluir gastos programados” está activo, los movimientos programados (Bola de Cristal) del resto del mes actúan como piso del gasto proyectado — nunca se suman al valor estadístico, para no contar un mismo gasto dos veces.</li>
          <li>Esta configuración fija el <strong>predeterminado del hogar</strong>. Cada integrante puede apartarse desde las fichas de «Proyección de cierre» en el resumen, y esa preferencia sólo afecta su propia vista.</li>
        </ul>
      </div>

      <div className="space-y-4">
        <div className="space-y-2 border border-border p-4">
          <Label htmlFor="projection-model">Modelo de proyección</Label>
          <Select value={projectionModel} onValueChange={(value) => setProjectionModel(value as ProjectionModel)}>
            <SelectTrigger id="projection-model">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="prorated_current">Extrapolación mensual</SelectItem>
              <SelectItem value="actual_to_date">Sin proyección</SelectItem>
              <SelectItem value="last_month">Mes anterior</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">{getProjectionHelp(projectionModel)}</p>
          <p className="text-xs text-muted-foreground">Predeterminado: <strong>Extrapolación mensual</strong>.</p>
        </div>

        <div className="space-y-3 border border-border p-4">
          <div className="flex items-center justify-between border border-border/60 bg-muted/30 px-3 py-2">
            <span className="text-xs text-muted-foreground">Incluir transferencias (excepto a reservas)</span>
            <Switch
              checked={includeTransfers}
              onCheckedChange={setIncludeTransfers}
              aria-label="Incluir transferencias en las proyecciones"
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Predeterminado: <strong>Sí</strong>. Las transferencias a reservas se excluyen automáticamente.
          </p>

          <div className="flex items-center justify-between border border-border/60 bg-muted/30 px-3 py-2">
            <span className="text-xs text-muted-foreground">Incluir gastos programados (Bola de Cristal)</span>
            <Switch
              checked={includeScheduledExpenses}
              onCheckedChange={setIncludeScheduledExpenses}
              aria-label="Incluir gastos programados en Gasto estimado"
              disabled={projectionModel === "actual_to_date"}
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Predeterminado: <strong>Sí</strong>. No aplica cuando el modelo es “Sin proyección”.
          </p>
        </div>

        <div className="space-y-2 border border-border p-4">
          <Label htmlFor="projection-sensitivity">Sensibilidad</Label>
          <Select
            value={projectionSensitivity}
            onValueChange={(value) => setProjectionSensitivity(value as ProjectionSensitivity)}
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
        <Button pending={saving} type="button" variant="outline" onClick={handleResetDefaults} disabled={saving}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
          {resetDone ? "Predeterminados restaurados" : "Restaurar predeterminados"}
        </Button>
        <Button pending={saving} onClick={handleSave} disabled={saving || resetDone}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saved ? "Guardado" : "Guardar cambios"}
        </Button>
      </div>

      {saveError && (
        <div className="flex items-center gap-2 border border-expense/40 bg-expense/10 px-3 py-2 text-xs text-expense">
          <AlertCircle className="h-4 w-4" /> {saveError}
        </div>
      )}
    </div>
  )
}

interface SettingsRatesProps {
  settings: Record<string, string>
}

type CustomCrypto = {
  id: string
  symbol: string
  name: string
}

type SearchCrypto = {
  id: string
  symbol: string
  name: string
}

const RATE_TYPES = [
  { key: "usd_oficial", label: "Oficial" },
  { key: "usd_crypto", label: "Crypto" },
  { key: "usd_tarjeta", label: "Tarjeta" },
  { key: "usd_mep", label: "MEP" },
]

const CRYPTO_OPTIONS = [
  { id: "bitcoin", symbol: "BTC", name: "Bitcoin" },
  { id: "ethereum", symbol: "ETH", name: "Ethereum" },
  { id: "solana", symbol: "SOL", name: "Solana" },
  { id: "ripple", symbol: "XRP", name: "Ripple" },
  { id: "cardano", symbol: "ADA", name: "Cardano" },
  { id: "polkadot", symbol: "DOT", name: "Polkadot" },
  { id: "chainlink", symbol: "LINK", name: "Chainlink" },
  { id: "avalanche-2", symbol: "AVAX", name: "Avalanche" },
  { id: "matic-network", symbol: "MATIC", name: "Polygon" },
  { id: "the-open-network", symbol: "TON", name: "TON" },
]

const DEFAULT_CRYPTOS = "bitcoin,ethereum,solana,ripple,cardano,polkadot,chainlink,avalanche-2"
const DEFAULT_REFRESH_INTERVAL = "5"

function normalizeCoinId(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
}

function parseCustomCryptos(raw: string | undefined): CustomCrypto[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .map((item) => ({
        id: normalizeCoinId(String(item?.id || "")),
        symbol: String(item?.symbol || "").trim().toUpperCase(),
        name: String(item?.name || "").trim(),
      }))
      .filter((item) => item.id)
  } catch {
    return []
  }
}

export function SettingsRates({ settings }: SettingsRatesProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [trackingConflict, setTrackingConflict] = useState(false)
  const [expectedTracking, setExpectedTracking] = useState(() => ({ tracked_cryptos: settings.tracked_cryptos ?? null, custom_cryptos: settings.custom_cryptos ?? null }))
  const [customCryptos, setCustomCryptos] = useState<CustomCrypto[]>(parseCustomCryptos(settings.custom_cryptos))
  const [newCoinQuery, setNewCoinQuery] = useState("")
  const [newCoinId, setNewCoinId] = useState("")
  const [newCoinSymbol, setNewCoinSymbol] = useState("")
  const [newCoinName, setNewCoinName] = useState("")
  const [customCryptoError, setCustomCryptoError] = useState<string | null>(null)
  const [customCryptoValidated, setCustomCryptoValidated] = useState<string | null>(null)
  const [searchingCoin, setSearchingCoin] = useState(false)
  const [searchResults, setSearchResults] = useState<SearchCrypto[]>([])
  const [showSearchDropdown, setShowSearchDropdown] = useState(false)

  const allCryptoOptions = useMemo(
    () => [
      ...CRYPTO_OPTIONS,
      ...customCryptos.map((coin) => ({ id: coin.id, symbol: coin.symbol || coin.id.toUpperCase(), name: coin.name || coin.id })),
    ],
    [customCryptos],
  )

  const [refreshInterval, setRefreshInterval] = useState(settings.rates_refresh_interval || DEFAULT_REFRESH_INTERVAL)
  const [retentionDays, setRetentionDays] = useState(String(normalizeMarketHistoryRetentionDays(settings[MARKET_HISTORY_RETENTION_KEY])))
  const [trackedTypes, setTrackedTypes] = useState<string[]>(
    settings.tracked_rate_types ? settings.tracked_rate_types.split(",") : RATE_TYPES.map((r) => r.key),
  )
  const [trackedCryptos, setTrackedCryptos] = useState<string[]>(
    (settings.tracked_cryptos ?? DEFAULT_CRYPTOS).split(",").filter(Boolean),
  )

  useEffect(() => {
    const query = newCoinQuery.trim()
    if (query.length < 2 || newCoinId) return

    let cancelled = false
    const timer = setTimeout(async () => {
      setSearchingCoin(true)
      try {
        const res = await fetch(`/api/cotizaciones/crypto/search?query=${encodeURIComponent(query)}`)
        const json = await res.json()
        if (cancelled) return

        if (!json?.success || !Array.isArray(json?.data)) {
          setSearchResults([])
          setShowSearchDropdown(false)
          return
        }

        const filtered = json.data.filter((coin: SearchCrypto) => !allCryptoOptions.some((opt) => opt.id === coin.id))
        setSearchResults(filtered)
        setShowSearchDropdown(filtered.length > 0)
      } catch {
        if (!cancelled) {
          setSearchResults([])
          setShowSearchDropdown(false)
        }
      } finally {
        if (!cancelled) setSearchingCoin(false)
      }
    }, 250)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [allCryptoOptions, newCoinQuery, newCoinId])

  function clearCoinSearchResults() {
    setSearchingCoin(false)
    setSearchResults([])
    setShowSearchDropdown(false)
  }

  const toggleType = (key: string) => {
    setTrackedTypes((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    )
  }

  const toggleCrypto = (id: string) => {
    setTrackedCryptos((prev) =>
      prev.includes(id) ? prev.filter((k) => k !== id) : [...prev, id],
    )
  }

  const handleSave = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    setSaveError(null)
    try {
      const result = await upsertMultipleSettings([
        { key: "rates_refresh_interval", value: refreshInterval },
        { key: "tracked_rate_types", value: trackedTypes.join(",") },
        { key: "tracked_cryptos", value: trackedCryptos.join(",") },
        { key: "custom_cryptos", value: JSON.stringify(customCryptos) },
      ], expectedTracking)

      if (!result.success) {
        setTrackingConflict(Boolean(result.conflict))
        setSaveError(result.error || "No se pudieron guardar los cambios")
        return
      }
      const retentionResult = await upsertMultipleGlobalSettings([
        { key: MARKET_HISTORY_RETENTION_KEY, value: retentionDays },
      ])
      if (!retentionResult.success) {
        setSaveError(retentionResult.error || "No se pudo guardar la retención del historial")
        return
      }

      setExpectedTracking({ tracked_cryptos: trackedCryptos.join(","), custom_cryptos: JSON.stringify(customCryptos) })
      const syncResponse = await fetch("/api/sync/all-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      }).catch(() => null)

      const syncPayload = await syncResponse?.json().catch(() => null)
      if (syncPayload && syncPayload.success === false && !syncPayload.partialSuccess) {
        setSaveError("Cambios guardados, pero no se pudo sincronizar cotizaciones en este momento")
      }

      setSaved(true)
      router.refresh()
      setTimeout(() => setSaved(false), 2000)
    } catch {
      setSaveError("Ocurrio un error inesperado al guardar")
    } finally {
      setSaving(false)
    }
  }

  const handleResetDefaults = async () => {
    setSaving(true)
    setSaved(false)
    setResetDone(false)
    setSaveError(null)
    const defaultTrackedTypes = RATE_TYPES.map((r) => r.key)
    const defaultTrackedCryptos = DEFAULT_CRYPTOS.split(",")
    setCustomCryptos([])
    clearCoinSearchResults()
    setNewCoinQuery("")
    setNewCoinId("")
    setNewCoinSymbol("")
    setNewCoinName("")
    setCustomCryptoValidated(null)
    setRefreshInterval(DEFAULT_REFRESH_INTERVAL)
    setRetentionDays(String(DEFAULT_MARKET_HISTORY_RETENTION_DAYS))
    setTrackedTypes(defaultTrackedTypes)
    setTrackedCryptos(defaultTrackedCryptos)
    try {
      const result = await upsertMultipleSettings([
        { key: "rates_refresh_interval", value: DEFAULT_REFRESH_INTERVAL },
        { key: "tracked_rate_types", value: defaultTrackedTypes.join(",") },
        { key: "tracked_cryptos", value: defaultTrackedCryptos.join(",") },
        { key: "custom_cryptos", value: "[]" },
      ], expectedTracking)

      if (!result.success) {
        setTrackingConflict(Boolean(result.conflict))
        setSaveError(result.error || "No se pudieron restaurar los valores")
        return
      }
      const retentionResult = await upsertMultipleGlobalSettings([
        { key: MARKET_HISTORY_RETENTION_KEY, value: String(DEFAULT_MARKET_HISTORY_RETENTION_DAYS) },
      ])
      if (!retentionResult.success) {
        setSaveError(retentionResult.error || "No se pudo restaurar la retención del historial")
        return
      }

      setExpectedTracking({ tracked_cryptos: defaultTrackedCryptos.join(","), custom_cryptos: "[]" })
      setResetDone(true)
      router.refresh()
      setTimeout(() => setResetDone(false), 2000)
    } catch {
      setSaveError("Ocurrio un error inesperado al restaurar")
    } finally {
      setSaving(false)
    }
  }

  const handleSelectSearchResult = (coin: SearchCrypto) => {
    setCustomCryptoError(null)
    setCustomCryptoValidated(`Asset validado: ${coin.name} (${coin.symbol})`)
    setNewCoinQuery(`${coin.name} (${coin.symbol})`)
    setNewCoinId(coin.id)
    setNewCoinSymbol(coin.symbol.toUpperCase())
    setNewCoinName(coin.name)
    clearCoinSearchResults()
  }

  const handleAddCustomCrypto = async () => {
    setCustomCryptoError(null)
    setCustomCryptoValidated(null)
    const id = normalizeCoinId(newCoinId)
    const symbol = newCoinSymbol.trim().toUpperCase()
    const name = newCoinName.trim()

    if (!id || !symbol || !name || !newCoinQuery.trim()) {
      setCustomCryptoError("Busca y selecciona un asset valido antes de agregar")
      return
    }
    if (allCryptoOptions.some((coin) => coin.id === id)) {
      setCustomCryptoError("Ese id ya existe en la lista")
      return
    }

    const next = [...customCryptos, { id, symbol, name }]
    setCustomCryptos(next)
    setTrackedCryptos((prev) => (prev.includes(id) ? prev : [...prev, id]))
    setCustomCryptoValidated(`Asset agregado: ${name} (${symbol})`)
    clearCoinSearchResults()
    setNewCoinQuery("")
    setNewCoinId("")
    setNewCoinSymbol("")
    setNewCoinName("")
  }

  const handleUpdateCustomCrypto = (id: string, field: keyof CustomCrypto, value: string) => {
    setCustomCryptoError(null)
    if (field !== "name") return

    setCustomCryptos((prev) =>
      prev.map((coin) => {
        if (coin.id !== id) return coin
        return { ...coin, name: value }
      }),
    )
  }

  const handleRemoveCustomCrypto = (id: string) => {
    setCustomCryptos((prev) => prev.filter((coin) => coin.id !== id))
    setTrackedCryptos((prev) => prev.filter((coinId) => coinId !== id))
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-display text-lg font-semibold">Cotizaciones y Criptomonedas</h3>
        <p className="text-sm text-muted-foreground">Fuentes de datos, sincronizacion y activos trackeados</p>
      </div>

      {/* Data sources */}
      <div className="space-y-3">
        <Label>Fuentes de datos</Label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="border bg-muted/30 p-4">
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium">Dolar</p>
                <a
                  href="https://dolarapi.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  dolarapi.com <ExternalLink className="h-2.5 w-2.5" />
                </a>
                <p className="text-[11px] text-muted-foreground">API gratuita, sin autenticacion</p>
              </div>
              <span className="border border-income/40 bg-income/20 px-2 py-0.5 text-[11px] font-medium text-income dark:bg-income/25 dark:border-income/45">Activo</span>
            </div>
          </div>

          <div className="border bg-muted/30 p-4">
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <p className="text-sm font-medium">Criptomonedas</p>
                <a
                  href="https://www.coingecko.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                >
                  coingecko.com <ExternalLink className="h-2.5 w-2.5" />
                </a>
                <p className="text-[11px] text-muted-foreground">API gratuita, precios en USD y ARS</p>
              </div>
              <span className="border border-income/40 bg-income/20 px-2 py-0.5 text-[11px] font-medium text-income dark:bg-income/25 dark:border-income/45">Activo</span>
            </div>
          </div>
        </div>
      </div>

      {/* Sync settings */}
      <div className="space-y-4">
        <div className="space-y-2">
          <Label>Frecuencia de actualización automática</Label>
          <Select value={refreshInterval} onValueChange={setRefreshInterval}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="1">Cada 1 minuto</SelectItem>
              <SelectItem value="2">Cada 2 minutos</SelectItem>
              <SelectItem value="5">Cada 5 minutos</SelectItem>
              <SelectItem value="15">Cada 15 minutos</SelectItem>
              <SelectItem value="30">Cada 30 minutos</SelectItem>
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Actualiza cotizaciones al cargar el dashboard, solo si han pasado los minutos configurados desde la última actualización.
          </p>
        </div>
        <div className="space-y-2">
          <Label>Retención del historial de mercado</Label>
          <Select value={retentionDays} onValueChange={setRetentionDays}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MARKET_HISTORY_RETENTION_OPTIONS.map((days) => (
                <SelectItem key={days} value={String(days)}>{days} días</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            Días de historial de proveedores que se conservan para los gráficos de cotizaciones.
          </p>
        </div>
      </div>

      {/* Tracked dollar types */}
      <div className="space-y-3">
        <Label>Tipos de cambio a trackear</Label>
        <div className="grid grid-cols-2 gap-2">
          {RATE_TYPES.map((rt) => (
            <button
              key={rt.key}
              type="button"
              onClick={() => toggleType(rt.key)}
              className={`flex items-center justify-between border px-3 py-2 text-sm transition-colors ${
                trackedTypes.includes(rt.key)
                  ? "border-foreground/20 bg-foreground/5 font-medium"
                  : "border-dashed text-muted-foreground"
              }`}
            >
              <span>{rt.label}</span>
              <div className={`h-2 w-2 rounded-full ${trackedTypes.includes(rt.key) ? "bg-income" : "bg-muted"}`} />
            </button>
          ))}
        </div>
      </div>

      {/* Tracked crypto assets */}
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <Label>Criptomonedas a trackear</Label>
          <span className="text-xs text-muted-foreground">{trackedCryptos.length} seleccionadas</span>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {allCryptoOptions.map((coin) => (
            <button
              key={coin.id}
              type="button"
              onClick={() => toggleCrypto(coin.id)}
              className={`flex items-center justify-between border px-3 py-2 text-sm transition-colors ${
                trackedCryptos.includes(coin.id)
                  ? "border-foreground/20 bg-foreground/5 font-medium"
                  : "border-dashed text-muted-foreground"
              }`}
            >
              <span className="flex items-center gap-2">
                <span className="font-mono text-[11px] text-muted-foreground">{coin.symbol}</span>
                {coin.name}
              </span>
              <div className={`h-2 w-2 rounded-full ${trackedCryptos.includes(coin.id) ? "bg-income" : "bg-muted"}`} />
            </button>
          ))}
        </div>
      </div>

      {/* Custom cryptos */}
      <div className="space-y-3">
        <Label>Agregar criptomonedas personalizadas</Label>
        <div className="grid gap-2 sm:grid-cols-[1.2fr_120px_1fr_auto]">
          <div className="relative">
            <Input
              placeholder="Busca en CoinGecko (ej: arbitrum)"
              value={newCoinQuery}
              onChange={(e) => {
                clearCoinSearchResults()
                setCustomCryptoError(null)
                setCustomCryptoValidated(null)
                setNewCoinQuery(e.target.value)
                setNewCoinId("")
                setNewCoinSymbol("")
                setNewCoinName("")
              }}
            />
            {showSearchDropdown && (
              <div className="absolute z-20 mt-1 max-h-56 w-full overflow-auto border border-foreground bg-background p-1">
                {searchResults.map((coin) => (
                  <button
                    key={coin.id}
                    type="button"
                    onClick={() => handleSelectSearchResult(coin)}
                    className="flex w-full items-center justify-between px-2 py-1.5 text-left text-sm hover:bg-muted"
                  >
                    <span>{coin.name}</span>
                    <span className="font-mono text-xs text-muted-foreground">{coin.symbol} · {coin.id}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <Input
            placeholder="Symbol"
            value={newCoinSymbol}
            readOnly
          />
          <Input
            placeholder="Nombre visible"
            value={newCoinName}
            onChange={(e) => setNewCoinName(e.target.value)}
          />
          <Button pending={searchingCoin} type="button" variant="outline" onClick={handleAddCustomCrypto} disabled={searchingCoin}>
            {searchingCoin ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />} Agregar
          </Button>
        </div>

        {customCryptoValidated && (
          <div className="border border-income/40 bg-income/10 px-3 py-2 text-xs text-income">
            {customCryptoValidated}
          </div>
        )}

        {customCryptoError && (
          <div className="flex items-center gap-2 border border-expense/40 bg-expense/10 px-3 py-2 text-xs text-expense">
            <AlertCircle className="h-4 w-4" /> {customCryptoError}
          </div>
        )}

        {customCryptos.length > 0 && (
          <div className="space-y-2 border p-3">
            {customCryptos.map((coin) => (
              <div key={coin.id} className="grid gap-2 sm:grid-cols-[1.2fr_120px_1fr_auto]">
                <Input
                  value={coin.id}
                  placeholder="id"
                  readOnly
                />
                <Input
                  value={coin.symbol}
                  placeholder="symbol"
                  readOnly
                />
                <Input
                  value={coin.name}
                  onChange={(e) => handleUpdateCustomCrypto(coin.id, "name", e.target.value)}
                  placeholder="nombre"
                />
                <Button type="button" variant="outline" onClick={() => handleRemoveCustomCrypto(coin.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <Button pending={saving} type="button" variant="outline" onClick={handleResetDefaults} disabled={saving || trackingConflict}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RotateCcw className="mr-2 h-4 w-4" />}
          {resetDone ? "Predeterminados restaurados" : "Restaurar predeterminados"}
        </Button>
        <Button pending={saving} onClick={handleSave} disabled={saving || resetDone || trackingConflict}>
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          {saved ? "Guardado" : "Guardar cambios"}
        </Button>
      </div>

      {trackingConflict && <Button type="button" variant="outline" onClick={() => window.location.reload()}>Recargar configuración</Button>}
      {saveError && (
        <div className="flex items-center gap-2 border border-expense/40 bg-expense/10 px-3 py-2 text-xs text-expense">
          <AlertCircle className="h-4 w-4" /> {saveError}
        </div>
      )}
    </div>
  )
}
