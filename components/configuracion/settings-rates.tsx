"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { Switch } from "@/components/ui/switch"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { upsertMultipleSettings } from "@/lib/actions/settings"
import { Loader2, Save, ExternalLink, RotateCcw } from "lucide-react"
import { useRouter } from "next/navigation"

interface SettingsRatesProps {
  settings: Record<string, string>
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
const DEFAULT_AUTO_SYNC = false
const DEFAULT_REFRESH_INTERVAL = "5"

export function SettingsRates({ settings }: SettingsRatesProps) {
  const router = useRouter()
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [resetDone, setResetDone] = useState(false)
  const [autoSync, setAutoSync] = useState(settings.auto_sync_rates === "true" ? true : DEFAULT_AUTO_SYNC)
  const [refreshInterval, setRefreshInterval] = useState(settings.rates_refresh_interval || DEFAULT_REFRESH_INTERVAL)
  const [trackedTypes, setTrackedTypes] = useState<string[]>(
    settings.tracked_rate_types ? settings.tracked_rate_types.split(",") : RATE_TYPES.map((r) => r.key),
  )
  const [trackedCryptos, setTrackedCryptos] = useState<string[]>(
    settings.tracked_cryptos ? settings.tracked_cryptos.split(",") : DEFAULT_CRYPTOS.split(","),
  )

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
    await upsertMultipleSettings([
      { key: "auto_sync_rates", value: autoSync ? "true" : "false" },
      { key: "rates_refresh_interval", value: refreshInterval },
      { key: "tracked_rate_types", value: trackedTypes.join(",") },
      { key: "tracked_cryptos", value: trackedCryptos.join(",") },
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
    const defaultTrackedTypes = RATE_TYPES.map((r) => r.key)
    const defaultTrackedCryptos = DEFAULT_CRYPTOS.split(",")
    setAutoSync(DEFAULT_AUTO_SYNC)
    setRefreshInterval(DEFAULT_REFRESH_INTERVAL)
    setTrackedTypes(defaultTrackedTypes)
    setTrackedCryptos(defaultTrackedCryptos)
    await upsertMultipleSettings([
      { key: "auto_sync_rates", value: DEFAULT_AUTO_SYNC ? "true" : "false" },
      { key: "rates_refresh_interval", value: DEFAULT_REFRESH_INTERVAL },
      { key: "tracked_rate_types", value: defaultTrackedTypes.join(",") },
      { key: "tracked_cryptos", value: defaultTrackedCryptos.join(",") },
    ])
    setSaving(false)
    setResetDone(true)
    router.refresh()
    setTimeout(() => setResetDone(false), 2000)
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-serif text-lg font-semibold">Cotizaciones y Criptomonedas</h3>
        <p className="text-sm text-muted-foreground">Fuentes de datos, sincronizacion y activos trackeados</p>
      </div>

      {/* Data sources */}
      <div className="space-y-3">
        <Label>Fuentes de datos</Label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-lg border bg-muted/30 p-4">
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
              <span className="rounded border border-income/40 bg-income/20 px-2 py-0.5 text-[11px] font-medium text-income dark:bg-income/25 dark:border-income/45">Activo</span>
            </div>
          </div>

          <div className="rounded-lg border bg-muted/30 p-4">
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
              <span className="rounded border border-income/40 bg-income/20 px-2 py-0.5 text-[11px] font-medium text-income dark:bg-income/25 dark:border-income/45">Activo</span>
            </div>
          </div>
        </div>
      </div>

      {/* Sync settings */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="space-y-0.5">
            <Label>Auto-sincronizar cotizaciones</Label>
            <p className="text-xs text-muted-foreground">
              Actualiza cotizaciones del dolar cuando cargas el dashboard (respetando la frecuencia configurada)
            </p>
          </div>
          <Switch checked={autoSync} onCheckedChange={setAutoSync} />
        </div>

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
            Solo sincroniza si han pasado los minutos especificados desde la última actualización automática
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
              className={`flex items-center justify-between rounded-md border px-3 py-2 text-sm transition-colors ${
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
          {CRYPTO_OPTIONS.map((coin) => (
            <button
              key={coin.id}
              type="button"
              onClick={() => toggleCrypto(coin.id)}
              className={`flex items-center justify-between rounded-md border px-3 py-2 text-sm transition-colors ${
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
