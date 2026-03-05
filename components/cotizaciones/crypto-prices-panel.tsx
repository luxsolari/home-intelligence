"use client"

import { useState, useEffect, useCallback } from "react"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { SparklineChart } from "@/components/ui/sparkline-chart"
import {
  RefreshCw,
  Loader2,
  Wifi,
  WifiOff,
  Clock,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  ArrowDownRight,
} from "lucide-react"
import { getChangeBadgeStyle, cn } from "@/lib/utils"

interface CryptoPrice {
  id: string
  symbol: string
  name: string
  color: string
  price_usd: number
  price_ars: number
  market_cap_usd: number
  change_24h_usd: number
  change_24h_ars: number
}

interface CryptoPricesPanelProps {
  refreshInterval?: number
  history?: Array<{ coin_id: string; price_usd: number; price_ars: number; created_at: string; recorded_at: string }>
}

export function CryptoPricesPanel({ refreshInterval = 5, history = [] }: CryptoPricesPanelProps) {
  const [prices, setPrices] = useState<CryptoPrice[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [lastFetched, setLastFetched] = useState<string | null>(null)
  const [showArs, setShowArs] = useState(false)

  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
  const sparklineByCoin = history.reduce(
    (acc, point) => {
      const ts = new Date(point.created_at || point.recorded_at).getTime()
      if (!Number.isFinite(ts) || ts < sevenDaysAgo) return acc
      if (!acc[point.coin_id]) acc[point.coin_id] = []
      acc[point.coin_id].push({
        value: showArs ? point.price_ars : point.price_usd,
        date: point.created_at || point.recorded_at,
      })
      return acc
    },
    {} as Record<string, Array<{ value: number; date: string }>>,
  )

  Object.keys(sparklineByCoin).forEach((coinId) => {
    sparklineByCoin[coinId] = sparklineByCoin[coinId].sort(
      (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime(),
    )
  })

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

  const formatMarketCap = (value: number) => {
    if (value >= 1e12) return `$${(value / 1e12).toFixed(2)}T`
    if (value >= 1e9) return `$${(value / 1e9).toFixed(2)}B`
    if (value >= 1e6) return `$${(value / 1e6).toFixed(2)}M`
    return `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }

  const formatChange = (value: number) => `${value >= 0 ? "+" : ""}${value.toFixed(2)}%`

  const fetchPrices = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await fetch("/api/cotizaciones/crypto")
      const json = await res.json()
      if (json.success) {
        setPrices(json.data)
        setLastFetched(new Date().toLocaleTimeString("es-AR", { hour: "2-digit", minute: "2-digit" }))
      } else {
        setError(json.error || "Error al obtener precios crypto")
      }
    } catch {
      setError("No se pudo conectar con la API")
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    fetchPrices()
  }, [fetchPrices])

  useEffect(() => {
    const interval = setInterval(fetchPrices, refreshInterval * 60 * 1000)
    return () => clearInterval(interval)
  }, [fetchPrices, refreshInterval])

  return (
    <Card className="p-6">
      <div className="space-y-4">
        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {error ? (
              <WifiOff className="h-4 w-4 text-muted-foreground" />
            ) : (
              <Wifi className="h-4 w-4 text-income" />
            )}
            <div>
              <h3 className="font-serif text-lg font-semibold">Criptomonedas en Vivo</h3>
              <p className="text-sm text-muted-foreground">
                Datos de coingecko.com
                {lastFetched && (
                  <span className="ml-2 inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {lastFetched}
                  </span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {/* ARS/USD toggle */}
            <div className="flex rounded-md border">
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

            <Button variant="outline" size="sm" onClick={fetchPrices} disabled={loading}>
              <RefreshCw className={`mr-2 h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
              Refrescar
            </Button>
          </div>
        </div>

        {/* Content */}
        {error ? (
          <div className="rounded-lg border border-dashed border-muted-foreground/25 p-4 text-center text-sm text-muted-foreground">
            {error}
          </div>
        ) : prices.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full">
              <thead>
                <tr className="border-b text-xs text-muted-foreground">
                  <th className="pb-2 text-left font-medium">#</th>
                  <th className="pb-2 text-left font-medium">Activo</th>
                  <th className="hidden pb-2 text-left font-medium md:table-cell">7d</th>
                  <th className="pb-2 text-right font-medium">Precio</th>
                  <th className="pb-2 text-right font-medium">24h</th>
                  <th className="hidden pb-2 text-right font-medium sm:table-cell">Market Cap</th>
                </tr>
              </thead>
              <tbody>
                {prices.map((coin, idx) => {
                  const change = showArs ? coin.change_24h_ars : coin.change_24h_usd
                  const isPositive = change >= 0
                  return (
                    <tr key={coin.id} className="border-b border-border/50 last:border-0">
                      <td className="py-3 text-xs text-muted-foreground">{idx + 1}</td>
                      <td className="py-3">
                        <div className="flex items-center gap-2.5">
                          <div
                            className="flex h-7 w-7 items-center justify-center rounded-full text-[10px] font-bold text-white"
                            style={{ backgroundColor: coin.color }}
                          >
                            {coin.symbol.slice(0, 3)}
                          </div>
                          <div>
                            <p className="text-sm font-medium">{coin.name}</p>
                            <p className="text-[11px] text-muted-foreground">{coin.symbol}</p>
                          </div>
                        </div>
                      </td>
                      <td className="hidden py-3 md:table-cell">
                        <div className="h-8 w-24">
                          {sparklineByCoin[coin.id] && sparklineByCoin[coin.id].length > 1 ? (
                            <SparklineChart
                              data={sparklineByCoin[coin.id]}
                              color={isPositive ? "#10b981" : "#ef4444"}
                              height={28}
                            />
                          ) : (
                            <div className="flex h-7 items-center text-[10px] text-muted-foreground">-</div>
                          )}
                        </div>
                      </td>
                      <td className="py-3 text-right font-mono text-sm font-semibold">
                        {showArs ? formatARS(coin.price_ars) : formatUSD(coin.price_usd)}
                      </td>
                      <td className="py-3 text-right">
                        <Badge
                          className={cn("font-mono text-[11px]", getChangeBadgeStyle(isPositive))}
                        >
                          {isPositive ? (
                            <ArrowUpRight className="mr-0.5 h-3 w-3" />
                          ) : (
                            <ArrowDownRight className="mr-0.5 h-3 w-3" />
                          )}
                          {formatChange(change)}
                        </Badge>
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
                {prices.filter((p) => p.change_24h_usd >= 0).length} en alza
              </span>
              <span className="flex items-center gap-1">
                <TrendingDown className="h-3 w-3 text-expense" />
                {prices.filter((p) => p.change_24h_usd < 0).length} en baja
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              Market cap total: {formatMarketCap(prices.reduce((sum, p) => sum + p.market_cap_usd, 0))}
            </p>
          </div>
        )}
      </div>
    </Card>
  )
}
