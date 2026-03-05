"use client"

import { Card } from "@/components/ui/card"
import { SparklineChart } from "@/components/ui/sparkline-chart"
import type { CryptoPrice } from "@/lib/types"
import { formatDateCompactAR } from "@/lib/utils"

interface CryptoPricesHistoryProps {
  history: CryptoPrice[]
}

export function CryptoPricesHistory({ history }: CryptoPricesHistoryProps) {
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
          <h3 className="font-serif text-lg font-semibold">Historial de Criptomonedas</h3>
          <p className="text-sm text-muted-foreground">Todavia no hay actualizaciones guardadas.</p>
        </div>
      </Card>
    )
  }

  // Group by coin for sparkline data
  const sparklineDataByCoin = history.reduce(
    (acc, price) => {
      if (!acc[price.coin_id]) {
        acc[price.coin_id] = []
      }
      acc[price.coin_id].push(price)
      return acc
    },
    {} as { [key: string]: CryptoPrice[] },
  )

  // Keep points from last 7 days for each coin
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000
  const last7DaysByCoin = Object.fromEntries(
    Object.entries(sparklineDataByCoin).map(([coinId, prices]) => [
      coinId,
      prices
        .filter((p) => {
          const ts = new Date(p.created_at).getTime()
          return Number.isFinite(ts) && ts >= sevenDaysAgo
        })
        .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
        .map((p) => ({ value: p.price_usd, date: p.created_at })),
    ]),
  )

  // Group by exact save timestamp (second precision) to allow multiple rows per day
  const groupedBySnapshot = history.reduce(
    (acc, price) => {
      const timestamp = new Date(price.created_at).getTime()
      const snapshotKey = Number.isFinite(timestamp)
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

  const sortedSnapshots = Object.keys(groupedBySnapshot).sort((a, b) => Number(b) - Number(a))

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
          <h3 className="font-serif text-lg font-semibold">Historial de Criptomonedas</h3>
          <p className="text-sm text-muted-foreground">Últimas actualizaciones de precios crypto</p>
        </div>

        <div className="space-y-4">
          {sortedSnapshots.slice(0, 20).map((snapshot) => {
            const prices = groupedBySnapshot[snapshot]
            // Sort prices according to predefined order
            const sortedPrices = [...prices].sort(
              (a, b) => COIN_ORDER.indexOf(a.coin_id) - COIN_ORDER.indexOf(b.coin_id),
            )

            const snapshotLabel = Number.isFinite(Number(snapshot))
              ? formatDateCompactAR(new Date(Number(snapshot)), { includeTime: true })
              : formatDateCompactAR(prices[0]?.recorded_at || "")

            return (
              <div key={snapshot} className="border-b border-border pb-4 last:border-0">
                <div className="mb-2 text-sm font-medium text-muted-foreground">
                  {snapshotLabel}
                </div>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {sortedPrices.map((price) => (
                    <div key={price.id} className="space-y-2 rounded-md bg-muted/50 px-3 py-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold">{price.symbol}</span>
                          <span className="text-[11px] text-muted-foreground">{price.name}</span>
                        </div>
                      </div>

                      {/* Sparkline showing 7-day price trend in USD */}
                      {last7DaysByCoin[price.coin_id] && last7DaysByCoin[price.coin_id].length > 0 && (
                        <div className="my-1 border-t border-border pt-2">
                          <SparklineChart
                            data={last7DaysByCoin[price.coin_id]}
                            color={(price.change_24h_usd ?? 0) >= 0 ? "#10b981" : "#ef4444"}
                            height={32}
                          />
                        </div>
                      )}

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
