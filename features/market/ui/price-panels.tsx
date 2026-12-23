"use client"

import Link from "next/link"
import { useMemo, useState } from "react"
import useSWR from "swr"
import {
  ArrowDownRight,
  ArrowUpRight,
  Clock,
  Loader2,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Wifi,
  WifiOff,
} from "lucide-react"
import { useTimeFormat, useTimezone } from "@/components/providers/preferences"
import { Button } from "@/components/ui/form-basics"
import { Badge, Card, SparklineChart } from "@/components/ui/display"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import type { CryptoPrice, ExchangeRate } from "@/lib/types"
import { cn, getChangeBadgeStyle } from "@/lib/utils"

interface LiveCryptoPrice {
  id: string
  symbol: string
  name: string
  color: string
  price_usd: number
  price_ars: number
  market_cap_usd: number | null
  change_24h_usd: number | null
  change_24h_ars: number | null
  sparkline_usd?: number[]
  sparkline_ars?: number[]
}

interface CryptoPricesPanelProps {
  refreshInterval?: number
  mode?: "live" | "history"
  initialPrices?: LiveCryptoPrice[]
  lastUpdated?: string | null
  trackedCoinIds?: string[]
}

async function fetchLiveCryptoPrices(url: string) {
  let result: { success: boolean; data: LiveCryptoPrice[]; warning?: string; error?: string }
  try {
    const response = await fetch(url)
    result = await response.json()
  } catch {
    throw new Error("No se pudo conectar con la API")
  }
  if (!result.success) throw new Error(result.error || "Error al obtener precios crypto")
  return {
    prices: result.data,
    warning: typeof result.warning === "string" ? result.warning : null,
    fetchedAt: new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }),
  }
}

export function CryptoPricesPanel({
  refreshInterval = 5,
  mode = "live",
  initialPrices = [],
  lastUpdated = null,
  trackedCoinIds = [],
}: CryptoPricesPanelProps) {
  const [showArs, setShowArs] = useState(false)
  const showLiveMode = mode === "live"
  const trackedCoinsKey = useMemo(
    () => trackedCoinIds.filter(Boolean).join(","),
    [trackedCoinIds],
  )
  const normalizedTrackedCoins = useMemo(
    () => (trackedCoinsKey ? trackedCoinsKey.split(",") : []),
    [trackedCoinsKey],
  )

  const query = trackedCoinsKey ? `?coins=${encodeURIComponent(trackedCoinsKey)}` : ""
  const { data: liveResult, error: fetchError, isValidating, mutate: refreshPrices } = useSWR(
    showLiveMode ? `/api/cotizaciones/crypto${query}` : null,
    fetchLiveCryptoPrices,
    {
      refreshInterval: refreshInterval * 60 * 1000,
      revalidateOnFocus: false,
      revalidateOnReconnect: false,
      refreshWhenHidden: false,
      refreshWhenOffline: true,
      onErrorRetry: (_error, _key, _config, revalidate, { retryCount }) => {
        setTimeout(() => revalidate({ retryCount }), refreshInterval * 60 * 1000)
      },
    },
  )
  const sourcePrices = showLiveMode ? liveResult?.prices ?? initialPrices : initialPrices
  const prices = normalizedTrackedCoins.length === 0
    ? sourcePrices
    : sourcePrices.filter((coin) => normalizedTrackedCoins.includes(coin.id))
  const loading = showLiveMode && isValidating
  const error = showLiveMode && fetchError instanceof Error ? fetchError.message : null
  const warning = showLiveMode && !error ? liveResult?.warning ?? null : null
  const lastFetched = liveResult?.fetchedAt ?? null

  const formatUSD = (value: number) => {
    if (value >= 1) {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value)
    }
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 2,
      maximumFractionDigits: 6,
    }).format(value)
  }

  const formatARS = (value: number) =>
    new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)

  const formatMarketCap = (value: number | null) => {
    if (value == null) return "-"
    if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`
    if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`
    if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`
    return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }

  const formatChange = (value: number | null) =>
    value == null ? "-" : `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`

  const formatRange = (values: number[]) => {
    if (!values || values.length === 0) return null
    const min = Math.min(...values)
    const max = Math.max(...values)
    const delta = max - min
    const base = min > 0 ? min : values[0] || 1
    const pct = base > 0 ? (delta / base) * 100 : 0
    return {
      pct,
      positive: values[values.length - 1] >= values[0],
    }
  }

  return (
    <Card className="p-6">
      <div className="space-y-4">
        {!loading && !error && prices.length === 0 && <p className="text-sm text-muted-foreground">No hay criptos para mostrar con tu seguimiento actual. <Link href="/activos" className="underline">Administrar seguimiento en Activos</Link></p>}
        {/* Header */}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            {error ? (
              <WifiOff className="h-4 w-4 text-muted-foreground" />
            ) : (
              <Wifi className="h-4 w-4 text-income" />
            )}
            <div>
              <h3 className="font-display text-lg font-semibold">Criptomonedas en Vivo</h3>
              <p className="text-sm text-muted-foreground">
                {showLiveMode ? "Datos de coingecko.com" : "Ultimo snapshot guardado en historial"}
                {(showLiveMode ? lastFetched : lastUpdated) && (
                  <span className="ml-2 inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {showLiveMode ? lastFetched : lastUpdated}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* ARS/USD toggle */}
            <div className="flex border">
              <button
                type="button"
                onClick={() => setShowArs(false)}
                className={`px-2.5 py-1 text-xs font-medium transition-colors ${!showArs ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
              >
                USD
              </button>
              <button
                type="button"
                onClick={() => setShowArs(true)}
                className={`px-2.5 py-1 text-xs font-medium transition-colors ${showArs ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"}`}
              >
                ARS
              </button>
            </div>

            {showLiveMode && (
              <Button pending={loading} variant="outline" size="sm" onClick={() => refreshPrices()} disabled={loading}>
                <RefreshCw className={`mr-2 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                Refrescar
              </Button>
            )}
          </div>
        </div>

        {/* Content */}
        {warning && !error && (
          <div className="border border-primary/40 bg-primary/5 p-3 text-xs text-foreground">
            {warning}
          </div>
        )}

        {error ? (
          <div className="border border-dashed border-muted-foreground/25 p-4 text-center text-sm text-muted-foreground">
            {error}
          </div>
        ) : prices.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="pb-2 text-left font-medium">#</th>
                  <th className="pb-2 text-left font-medium">Activo</th>
                  <th className="pb-2 text-right font-medium">Precio</th>
                  <th className="pb-2 text-right font-medium">24h</th>
                  <th className="hidden pb-2 text-right font-medium md:table-cell">7d</th>
                  <th className="hidden pb-2 font-medium md:table-cell">
                    <div className="flex justify-end gap-2">
                      <span className="w-[72px] text-center">30d</span>
                      <span className="w-[72px]" aria-hidden="true" />
                    </div>
                  </th>
                  <th className="hidden pb-2 text-right font-medium sm:table-cell">Market Cap</th>
                </tr>
              </thead>
              <tbody>
                {prices.map((coin, idx) => {
                  const change = showArs ? coin.change_24h_ars : coin.change_24h_usd
                  const isPositive = (change ?? 0) >= 0
                  return (
                    <tr key={coin.id} className="border-b border-border/50 last:border-0">
                      <td className="py-3 text-xs text-muted-foreground">{idx + 1}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="flex h-7 w-9 shrink-0 items-center justify-center border border-border bg-muted font-mono text-[10px] font-bold uppercase tracking-[0.06em]">
                            {coin.symbol.slice(0, 4)}
                          </div>
                          <div>
                            <p className="text-sm font-medium">{coin.name}</p>
                            <p className="text-[11px] text-muted-foreground">{coin.symbol}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-3 text-right font-mono text-sm font-semibold">
                        {showArs ? formatARS(coin.price_ars) : formatUSD(coin.price_usd)}
                      </td>
                      <td className="py-3 text-right">
                        <Badge
                          className={cn("w-[72px] justify-center font-mono text-[11px] tabular-nums", getChangeBadgeStyle(isPositive))}
                        >
                          {isPositive ? (
                            <ArrowUpRight className="mr-0.5 h-3 w-3" />
                          ) : (
                            <ArrowDownRight className="mr-0.5 h-3 w-3" />
                          )}
                          {formatChange(change)}
                        </Badge>
                      </td>
                      <td className="hidden py-3 md:table-cell">
                        <div className="flex justify-end">
                          {(() => {
                            const series = (showArs ? coin.sparkline_ars : coin.sparkline_usd) || []
                            const range7d = formatRange(series.slice(-7))
                            if (!range7d) return <span className="text-[10px] text-muted-foreground">-</span>
                            return (
                              <Badge
                                className={cn("w-[72px] justify-center font-mono text-[11px] tabular-nums", getChangeBadgeStyle(range7d.positive))}
                              >
                                {range7d.pct.toFixed(2)}%
                              </Badge>
                            )
                          })()}
                        </div>
                      </td>
                      <td className="hidden py-3 md:table-cell">
                        <div className="flex items-center justify-end gap-2">
                          {(() => {
                            const range = formatRange((showArs ? coin.sparkline_ars : coin.sparkline_usd) || [])
                            if (!range) return null
                            return (
                              <Badge
                                className={cn("w-[72px] justify-center font-mono text-[11px] tabular-nums", getChangeBadgeStyle(range.positive))}
                              >
                                {range.pct.toFixed(2)}%
                              </Badge>
                            )
                          })()}
                          <div className="flex h-8 w-[72px] items-center justify-center text-foreground">
                            <div className="h-8 w-16">
                              {(showArs ? coin.sparkline_ars : coin.sparkline_usd) &&
                              (showArs ? coin.sparkline_ars : coin.sparkline_usd)!.length > 0 ? (
                                <SparklineChart
                                  data={(showArs ? coin.sparkline_ars : coin.sparkline_usd)!.map((v, i) => ({ value: v, date: String(i) }))}
                                  height={28}
                                  emphasizeVariation
                                />
                              ) : (
                                <div className="flex h-7 items-center text-[10px] text-muted-foreground">-</div>
                              )}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="hidden py-3 text-right font-mono text-xs text-muted-foreground sm:table-cell">
                        {formatMarketCap(coin.market_cap_usd)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : loading ? (
          <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Cargando precios crypto...
          </div>
        ) : null}

        {/* Summary row */}
        {prices.length > 0 && (
          <div className="flex items-center justify-between border-t pt-3">
            <div className="flex items-center gap-4 text-xs text-muted-foreground">
              <span className="flex items-center gap-1">
                <TrendingUp className="h-3 w-3 text-income" />
                {prices.filter((p) => (p.change_24h_usd ?? 0) >= 0).length} en alza
              </span>
              <span className="flex items-center gap-1">
                <TrendingDown className="h-3 w-3 text-expense" />
                {prices.filter((p) => (p.change_24h_usd ?? 0) < 0).length} en baja
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Market cap total: {formatMarketCap(prices.reduce((sum, p) => sum + (p.market_cap_usd ?? 0), 0))}
            </p>
          </div>
        )}
      </div>
    </Card>
  )
}

interface ExchangeRateHistoryProps {
  history: ExchangeRate[]
}

export function ExchangeRateHistory({ history }: ExchangeRateHistoryProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
    }).format(value)
  }

  const getRateLabel = (type: string) => {
    const labels: { [key: string]: string } = {
      usd_oficial: "USD Oficial",
      usd_crypto: "USD Crypto",
      usd_tarjeta: "USD Tarjeta",
      usd_mep: "USD MEP",
    }
    return labels[type] || type
  }

  const groupedBySnapshot = history.reduce(
    (acc, rate) => {
      const timestamp = new Date(rate.created_at).getTime()
      const snapshotKey = rate.sync_run_id
        ? `run:${rate.sync_run_id}`
        : Number.isFinite(timestamp)
        ? String(Math.floor(timestamp / 1000) * 1000)
        : `${rate.recorded_at}-fallback`

      if (!acc[snapshotKey]) {
        acc[snapshotKey] = []
      }
      acc[snapshotKey].push(rate)
      return acc
    },
    {} as { [key: string]: ExchangeRate[] },
  )

  const sortedSnapshots = Object.keys(groupedBySnapshot).sort((a, b) => {
    const aRate = groupedBySnapshot[a]?.[0]
    const bRate = groupedBySnapshot[b]?.[0]
    const aTs = aRate ? new Date(aRate.created_at).getTime() : 0
    const bTs = bRate ? new Date(bRate.created_at).getTime() : 0
    return bTs - aTs
  })

  // Define the order of rate types for consistent display
  const RATE_TYPE_ORDER = ["usd_oficial", "usd_crypto", "usd_tarjeta", "usd_mep"]

  return (
    <Card className="p-6">
      <div className="space-y-4">
        <div>
          <h3 className="font-display text-lg font-semibold">Historial de Cotizaciones</h3>
          <p className="text-sm text-muted-foreground">Últimas actualizaciones de cotizaciones</p>
        </div>

        <div className="space-y-4">
          {sortedSnapshots.slice(0, 5).map((snapshot) => {
            const rates = groupedBySnapshot[snapshot]
            // Sort rates according to predefined order
            const sortedRates = [...rates].sort(
              (a, b) => RATE_TYPE_ORDER.indexOf(a.rate_type) - RATE_TYPE_ORDER.indexOf(b.rate_type),
            )

            const snapshotDate = rates[0]?.created_at ? new Date(rates[0].created_at) : null
            const label = snapshotDate
              ? formatDateTimeInTZ(snapshotDate, timezone, { timeFormat })
              : "Desconocido"

            return (
              <div key={snapshot} className="border-b border-border pb-4 last:border-0">
                <div className="mb-2 text-sm font-medium text-muted-foreground">
                  {label}
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {sortedRates.map((rate) => (
                    <div key={rate.id} className="space-y-2 bg-muted/50 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">{getRateLabel(rate.rate_type)}</span>
                          {rate.source === "api" && (
                            <span className="border border-dashed border-foreground/50 px-1 py-0.5 font-mono text-[9px] uppercase tracking-[0.12em] text-foreground/80">
                              API
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-[11px] text-muted-foreground">
                        <span>Compra</span>
                        <span className="text-right">Venta</span>
                        <span className="text-right">Spread</span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 font-mono text-sm font-semibold">
                        <span>{formatCurrency(rate.buy_rate)}</span>
                        <span className="text-right">{formatCurrency(rate.sell_rate)}</span>
                        <span className="text-right">{formatCurrency(rate.spread)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </Card>
  )
}

interface CryptoPricesHistoryProps {
  history: CryptoPrice[]
}

export function CryptoPricesHistory({ history }: CryptoPricesHistoryProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  const formatUSD = (value: number) => {
    if (value >= 1) {
      return new Intl.NumberFormat("en-US", {
        style: "currency",
        currency: "USD",
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(value)
    }
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      minimumFractionDigits: 4,
      maximumFractionDigits: 8,
    }).format(value)
  }

  const formatARS = (value: number) => {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  const formatChange = (value: number | null) => {
    if (value === null || value === undefined) return "-"
    return `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`
  }

  if (history.length === 0) {
    return (
      <Card className="p-6">
        <div className="space-y-2">
          <h3 className="font-display text-lg font-semibold">Historial de Criptomonedas</h3>
          <p className="text-sm text-muted-foreground">Todavia no hay actualizaciones guardadas.</p>
        </div>
      </Card>
    )
  }

  // Group by exact save timestamp (second precision) to allow multiple rows per day
  const groupedBySnapshot = history.reduce(
    (acc, price) => {
      const timestamp = new Date(price.created_at).getTime()
      const snapshotKey = price.sync_run_id
        ? `run:${price.sync_run_id}`
        : Number.isFinite(timestamp)
        ? String(Math.floor(timestamp / 1000) * 1000)
        : `${price.recorded_at}-${price.id}`

      if (!acc[snapshotKey]) {
        acc[snapshotKey] = []
      }
      acc[snapshotKey].push(price)
      return acc
    },
    {} as { [key: string]: CryptoPrice[] },
  )

  const sortedSnapshots = Object.keys(groupedBySnapshot).sort((a, b) => {
    const aPrice = groupedBySnapshot[a]?.[0]
    const bPrice = groupedBySnapshot[b]?.[0]
    const aTs = aPrice ? new Date(aPrice.created_at).getTime() : 0
    const bTs = bPrice ? new Date(bPrice.created_at).getTime() : 0
    return bTs - aTs
  })

  // Define the order of coins for consistent display
  const COIN_ORDER = [
    "bitcoin",
    "ethereum",
    "solana",
    "ripple",
    "cardano",
    "polkadot",
    "chainlink",
    "avalanche-2",
    "matic-network",
    "the-open-network",
  ]

  return (
    <Card className="p-6">
      <div className="space-y-4">
        <div>
          <h3 className="font-display text-lg font-semibold">Historial de Criptomonedas</h3>
          <p className="text-sm text-muted-foreground">Últimas actualizaciones de precios crypto</p>
        </div>

        <div className="space-y-4">
          {sortedSnapshots.slice(0, 5).map((snapshot) => {
            const prices = groupedBySnapshot[snapshot]
            // Sort prices according to predefined order
            const sortedPrices = [...prices].sort(
              (a, b) => COIN_ORDER.indexOf(a.coin_id) - COIN_ORDER.indexOf(b.coin_id),
            )

            const snapshotDate = prices[0]?.created_at ? new Date(prices[0].created_at) : null
            const label = snapshotDate
              ? formatDateTimeInTZ(snapshotDate, timezone, { timeFormat })
              : "Desconocido"

            return (
              <div key={snapshot} className="border-b border-border pb-4 last:border-0">
                <div className="mb-2 text-sm font-medium text-muted-foreground">
                  {label}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {sortedPrices.map((price) => (
                    <div key={price.id} className="space-y-2 bg-muted/50 px-3 py-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{price.symbol}</span>
                          <span className="text-[11px] text-muted-foreground">{price.name}</span>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-[11px] text-muted-foreground">
                        <span>USD</span>
                        <span>ARS</span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 font-mono text-xs font-semibold">
                        <span>{formatUSD(price.price_usd)}</span>
                        <span>{formatARS(price.price_ars)}</span>
                      </div>

                      {(price.change_24h_usd !== null || price.change_24h_ars !== null) && (
                        <div className="border-t border-border pt-1">
                          <div className="text-[10px] text-muted-foreground">Cambio 24h</div>
                          <div className="flex items-center justify-between text-[10px]">
                            <span
                              className={
                                (price.change_24h_usd ?? 0) >= 0 ? "text-income" : "text-expense"
                              }
                            >
                              {formatChange(price.change_24h_usd)}
                            </span>
                            <span
                              className={
                                (price.change_24h_ars ?? 0) >= 0 ? "text-income" : "text-expense"
                              }
                            >
                              {formatChange(price.change_24h_ars)}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </Card>
  )
}
