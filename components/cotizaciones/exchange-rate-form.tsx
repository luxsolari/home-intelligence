"use client"

import type React from "react"

import { useState, useEffect, useCallback } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { updateExchangeRate } from "@/lib/actions/exchange-rates"
import { Loader2, RefreshCw, Wifi, WifiOff, Clock } from "lucide-react"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import { logClientError } from "@/lib/server-error-utils"
import { SparklineChart } from "@/components/ui/sparkline-chart"
import { cn, getChangeBadgeStyle } from "@/lib/utils"

interface LiveRate {
  rate_type: string
  name: string
  buy_rate: number
  sell_rate: number
  spread: number
  updated_at: string
  source: string
  sparkline?: number[]
  sparkline_source?: "dolarapi" | "fallback" | "none"
}

type RateKey = "oficial" | "crypto" | "tarjeta" | "mep"
type RateValue = { buy: number; sell: number }
type RatesState = Record<RateKey, RateValue>

interface ExchangeRateFormProps {
  currentRates: RatesState
  refreshInterval?: number
}

const RATE_CONFIG = [
  { key: "oficial", type: "usd_oficial", label: "USD Oficial", color: "bg-blue-500" },
  { key: "crypto", type: "usd_crypto", label: "USD Crypto", color: "bg-orange-500" },
  { key: "tarjeta", type: "usd_tarjeta", label: "USD Tarjeta", color: "bg-purple-500" },
  { key: "mep", type: "usd_mep", label: "USD MEP", color: "bg-emerald-500" },
] as const

export function ExchangeRateForm({ currentRates, refreshInterval = 5 }: ExchangeRateFormProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [loading, setLoading] = useState(false)
  const [syncing, setSyncing] = useState(false)
  const [fetchingLive, setFetchingLive] = useState(false)
  const [rates, setRates] = useState(currentRates)
  const [liveRates, setLiveRates] = useState<LiveRate[]>([])
  const [liveError, setLiveError] = useState<string | null>(null)
  const [liveWarning, setLiveWarning] = useState<string | null>(null)
  const [lastFetched, setLastFetched] = useState<string | null>(null)

  const colorMap: Record<string, string> = {
    "bg-blue-500": "#3b82f6",
    "bg-orange-500": "#f97316",
    "bg-purple-500": "#a855f7",
    "bg-emerald-500": "#10b981",
  }

  const formatCurrency = (value: number) => 
    new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2 }).format(value)

  const getLiveRate = (rateType: string) => liveRates.find((r) => r.rate_type === rateType)
  const getBlueRate = () => liveRates.find((r) => r.rate_type === "usd_blue")

  const getDiff = (rateType: string, currentValue: number) => {
    const live = getLiveRate(rateType)
    if (!live || !currentValue) return null
    return live.buy_rate - currentValue
  }

  const formatPct = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`

  const get24hChange = (series?: number[]) => {
    if (!series || series.length < 2) return null
    const previous = series[series.length - 2]
    const latest = series[series.length - 1]
    if (!Number.isFinite(previous) || previous === 0) return null
    const pct = ((latest - previous) / previous) * 100
    return { pct, positive: pct >= 0 }
  }

  const getRange = (series?: number[]) => {
    if (!series || series.length < 2) return null
    const min = Math.min(...series)
    const max = Math.max(...series)
    const base = min > 0 ? min : series[0] || 1
    if (!Number.isFinite(base) || base === 0) return null
    const pct = ((max - min) / base) * 100
    return {
      pct,
      positive: series[series.length - 1] >= series[0],
    }
  }

  const fetchLiveRates = useCallback(async () => {
    setFetchingLive(true)
    setLiveError(null)
    setLiveWarning(null)
    try {
      const res = await fetch("/api/cotizaciones")
      const json = await res.json()
      if (json.success) {
        setLiveRates(json.data)
        setLiveWarning(typeof json.warning === "string" ? json.warning : null)
        setLastFetched(new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }))
      } else {
        setLiveError(json.error || "Error al obtener cotizaciones")
      }
    } catch {
      setLiveError("No se pudo conectar con la API")
    } finally {
      setFetchingLive(false)
    }
  }, [])

  // Fetch live rates on mount
  useEffect(() => {
    fetchLiveRates()
  }, [fetchLiveRates])

  // Auto-refresh based on configured interval
  useEffect(() => {
    const interval = setInterval(fetchLiveRates, refreshInterval * 60 * 1000)
    return () => clearInterval(interval)
  }, [fetchLiveRates, refreshInterval])

  const handleSyncFromAPI = async () => {
    setSyncing(true)
    try {
      const res = await fetch("/api/sync/all-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      })
      const result = await res.json()

      if (result.success && result.rates) {
        const newRates = { ...rates }
        result.rates.forEach((r: LiveRate) => {
          const config = RATE_CONFIG.find((c) => c.type === r.rate_type)
          if (config) {
            newRates[config.key] = { buy: r.buy_rate, sell: r.sell_rate }
          }
        })
        setRates(newRates)
        router.refresh()
        toast({
          title: "Cotizaciones sincronizadas",
          description: "Las cotizaciones se actualizaron desde la API",
        })
      } else {
        toast({
          title: "Error al sincronizar",
          description: result.error || "Error al sincronizar cotizaciones",
          variant: "destructive",
        })
      }
    } catch (error) {
      logClientError("Error syncing:", error)
      toast({
        title: "Error",
        description: "Ocurrió un error inesperado",
        variant: "destructive",
      })
    } finally {
      setSyncing(false)
    }
  }

  const handleApplyLiveRate = (rateType: string, key: RateKey) => {
    const live = getLiveRate(rateType)
    if (live) {
      setRates((prev) => ({ ...prev, [key]: { buy: live.buy_rate, sell: live.sell_rate } }))
    }
  }

  const handleApplyAllLive = () => {
    const newRates = { ...rates }
    RATE_CONFIG.forEach((config) => {
      const live = getLiveRate(config.type)
      if (live) {
        newRates[config.key] = { buy: live.buy_rate, sell: live.sell_rate }
      }
    })
    setRates(newRates)
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setLoading(true)

    try {
      await Promise.all([
        updateExchangeRate("usd_oficial", rates.oficial.buy, rates.oficial.sell),
        updateExchangeRate("usd_crypto", rates.crypto.buy, rates.crypto.sell),
        updateExchangeRate("usd_tarjeta", rates.tarjeta.buy, rates.tarjeta.sell),
        updateExchangeRate("usd_mep", rates.mep.buy, rates.mep.sell),
      ])

      router.refresh()
    } catch (error) {
      logClientError("Error updating rates:", error)
    } finally {
      setLoading(false)
    }
  }

  const blueRate = getBlueRate()

  return (
    <div className="space-y-4">
      {/* Live rates panel */}
      <Card className="p-6">
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              {liveError ? (
                <WifiOff className="h-4 w-4 text-muted-foreground" />
              ) : (
                <Wifi className="h-4 w-4 text-income" />
              )}
              <div>
                <h3 className="font-display text-lg font-semibold">Cotizaciones en Vivo</h3>
                <p className="text-sm text-muted-foreground">
                  Datos de dolarapi.com
                  {lastFetched && (
                    <span className="ml-2 inline-flex items-center gap-1">
                      <Clock className="h-3 w-3" /> {lastFetched}
                    </span>
                  )}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" size="sm" onClick={fetchLiveRates} disabled={fetchingLive}>
                <RefreshCw className={`mr-2 h-3.5 w-3.5 ${fetchingLive ? "animate-spin" : ""}`} />
                Refrescar
              </Button>
              <Button type="button" size="sm" onClick={handleSyncFromAPI} disabled={syncing || liveRates.length === 0}>
                {syncing ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-2 h-3.5 w-3.5" />}
                Sincronizar y guardar
              </Button>
            </div>
          </div>

          {liveWarning && !liveError && (
            <div className="rounded-lg border border-primary/40 bg-primary/5 p-3 text-xs text-foreground">
              {liveWarning}
            </div>
          )}

          {liveError ? (
            <div className="rounded-lg border border-dashed border-muted-foreground/25 p-4 text-center text-sm text-muted-foreground">
              {liveError}
            </div>
          ) : liveRates.length > 0 ? (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              {RATE_CONFIG.map((config) => {
                const live = getLiveRate(config.type)
                const diff = getDiff(config.type, currentRates[config.key].buy)
                if (!live) return null
                const series = live.sparkline || []
                const change24h = get24hChange(series)
                const range7d = getRange(series.slice(-7))
                const range30d = getRange(series)
                return (
                  <button
                    type="button"
                    key={config.type}
                    onClick={() => handleApplyLiveRate(config.type, config.key)}
                    className="group relative rounded-lg border bg-card p-4 text-left transition-colors hover:border-foreground/20 hover:bg-muted/50"
                  >
                    <div className="mb-1 flex items-center gap-2">
                      <div className={`h-2 w-2 rounded-full ${config.color}`} />
                      <span className="text-xs font-medium text-muted-foreground">{config.label}</span>
                    </div>
                    <div className="mb-2 h-8 w-full border-b border-border pb-1">
                      {live.sparkline && live.sparkline.length > 1 ? (
                        <SparklineChart
                          data={live.sparkline.map((value, idx) => ({ value, date: String(idx) }))}
                          color={colorMap[config.color] || "#10b981"}
                          height={24}
                          emphasizeVariation
                        />
                      ) : (
                        <div className="flex h-6 items-center justify-center text-[10px] text-muted-foreground">Sin historial 30d proveedor</div>
                      )}
                    </div>
                    <div className="flex items-baseline gap-2">
                      <span className="font-mono text-lg font-bold">{formatCurrency(live.buy_rate)}</span>
                    </div>
                    <div className="mt-1 flex items-center justify-between">
                      <span className="text-[11px] text-muted-foreground">
                        V: {formatCurrency(live.sell_rate)}
                      </span>
                      <span className="text-[10px] text-muted-foreground">
                        {diff !== null ? `${diff > 0 ? "+" : ""}${formatCurrency(diff)} vs guardado` : ""}
                      </span>
                    </div>
                    <div className="mt-1 flex items-center justify-end gap-1 text-[9px] uppercase tracking-wide text-muted-foreground">
                      <span className="w-[62px] text-center">24h</span>
                      <span className="w-[62px] text-center">7d</span>
                      <span className="w-[62px] text-center">30d</span>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-end gap-1">
                      {change24h ? (
                        <Badge className={cn("w-[62px] justify-center font-mono text-[10px] tabular-nums", getChangeBadgeStyle(change24h.positive))}>
                          {formatPct(change24h.pct)}
                        </Badge>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">-</span>
                      )}
                      {range7d ? (
                        <Badge className={cn("w-[62px] justify-center font-mono text-[10px] tabular-nums", getChangeBadgeStyle(range7d.positive))}>
                          {range7d.pct.toFixed(2)}%
                        </Badge>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">-</span>
                      )}
                      {range30d ? (
                        <Badge className={cn("w-[62px] justify-center font-mono text-[10px] tabular-nums", getChangeBadgeStyle(range30d.positive))}>
                          {range30d.pct.toFixed(2)}%
                        </Badge>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">-</span>
                      )}
                    </div>
                    <span className="absolute right-2 top-2 text-[10px] text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100">
                      Click para aplicar
                    </span>
                  </button>
                )
              })}

              {/* Blue rate as extra info */}
              {blueRate && (
                <div className="rounded-lg border border-dashed bg-card p-4">
                  <div className="mb-1 flex items-center gap-2">
                    <div className="h-2 w-2 rounded-full bg-sky-500" />
                    <span className="text-xs font-medium text-muted-foreground">USD Blue</span>
                  </div>
                  <div className="flex items-baseline gap-2">
                    <span className="font-mono text-lg font-bold">{formatCurrency(blueRate.buy_rate)}</span>
                  </div>
                  <span className="text-[11px] text-muted-foreground">
                    V: {formatCurrency(blueRate.sell_rate)}
                  </span>
                </div>
              )}
            </div>
          ) : fetchingLive ? (
            <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Cargando cotizaciones...
            </div>
          ) : null}

          {liveRates.length > 0 && (
            <div className="flex items-center justify-between border-t pt-3">
              <p className="text-xs text-muted-foreground">
                Hace click en una cotizacion para aplicarla al formulario, o usa los botones de arriba.
              </p>
              <Button type="button" variant="ghost" size="sm" onClick={handleApplyAllLive} className="text-xs">
                Aplicar todas al formulario
              </Button>
            </div>
          )}
        </div>
      </Card>

      {/* Manual form */}
      <form onSubmit={handleSubmit}>
        <Card className="p-6">
          <div className="space-y-6">
            <div>
              <h3 className="font-display text-lg font-semibold">Cotizaciones Guardadas</h3>
              <p className="text-sm text-muted-foreground">Ajusta manualmente o aplica valores en vivo y guarda</p>
            </div>

            <div className="grid gap-6 sm:grid-cols-2">
              {RATE_CONFIG.map((config) => {
                const diff = getDiff(config.type, rates[config.key].buy)
                return (
                  <div key={config.key} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Label htmlFor={config.key} className="flex items-center gap-2">
                        <div className={`h-2 w-2 rounded-full ${config.color}`} />
                        {config.label}
                      </Label>
                      {diff !== null && diff !== 0 && (
                        <span className={`text-[11px] ${diff > 0 ? "text-income" : "text-expense"}`}>
                          {diff > 0 ? "+" : ""}{formatCurrency(diff)} vs guardado
                        </span>
                      )}
                    </div>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div className="space-y-1">
                        <Label htmlFor={`${config.key}-buy`} className="text-[11px] text-muted-foreground">
                          Compra
                        </Label>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground">$</span>
                          <Input
                            id={`${config.key}-buy`}
                            type="number"
                            step="0.01"
                            value={rates[config.key].buy}
                            onChange={(e) =>
                              setRates({
                                ...rates,
                                [config.key]: {
                                  ...rates[config.key],
                                  buy: Number.parseFloat(e.target.value || "0"),
                                },
                              })
                            }
                            required
                          />
                        </div>
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`${config.key}-sell`} className="text-[11px] text-muted-foreground">
                          Venta
                        </Label>
                        <div className="flex items-center gap-2">
                          <span className="text-muted-foreground">$</span>
                          <Input
                            id={`${config.key}-sell`}
                            type="number"
                            step="0.01"
                            value={rates[config.key].sell}
                            onChange={(e) =>
                              setRates({
                                ...rates,
                                [config.key]: {
                                  ...rates[config.key],
                                  sell: Number.parseFloat(e.target.value || "0"),
                                },
                              })
                            }
                            required
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            <Button type="submit" disabled={loading} className="w-full sm:w-auto">
              {loading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Guardar Cotizaciones
            </Button>
          </div>
        </Card>
      </form>
    </div>
  )
}
