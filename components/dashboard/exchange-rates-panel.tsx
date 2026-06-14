"use client"

import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { RefreshCw, Wifi, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { getCategoryBadgeStyle, getChangeBadgeStyle, cn } from "@/lib/utils"
import { SparklineChart } from "@/components/ui/sparkline-chart"

interface ExchangeRate {
  type: string
  label: string
  buy: number
  sell: number
  spread: number
}

interface ExchangeRatesPanelProps {
  rates: ExchangeRate[]
  lastUpdated: string
  sparklineByType?: Record<string, number[]>
  onRefresh?: () => void
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function average(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

export function ExchangeRatesPanel({ rates, lastUpdated, sparklineByType = {}, onRefresh }: ExchangeRatesPanelProps) {
  const buyValues = rates.map((rate) => rate.buy)
  const sellValues = rates.map((rate) => rate.sell)
  const spreadValues = rates.map((rate) => rate.spread)

  const formatRate = (value: number) => {
    return new Intl.NumberFormat("es-AR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  const formatRange = (values: number[]) => {
    if (!values || values.length === 0) return null
    const min = Math.min(...values)
    const max = Math.max(...values)
    const delta = max - min
    const base = min > 0 ? min : values[0] || 1
    const pct = base > 0 ? (delta / base) * 100 : 0
    return {
      delta,
      pct,
      positive: values[values.length - 1] >= values[0],
    }
  }

  const format24h = (values: number[]) => {
    if (!values || values.length < 2) return null
    const previous = values[values.length - 2]
    const latest = values[values.length - 1]
    if (!Number.isFinite(previous) || previous === 0) return null
    const pct = ((latest - previous) / previous) * 100
    return {
      pct,
      positive: pct >= 0,
    }
  }

  return (
    <Card className="p-6 h-full flex flex-col">
      <div className="space-y-4 flex flex-col flex-1">
        {/* Header -- matches CryptoPricesPanel style */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Wifi className="h-4 w-4 text-income" />
            <div>
              <h3 className="font-serif text-lg font-semibold">Dolar en Vivo</h3>
              <p className="text-sm text-muted-foreground">
                Ultimo snapshot guardado en historial
                {lastUpdated && (
                  <span className="ml-2 inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {lastUpdated}
                  </span>
                )}
              </p>
            </div>
          </div>

          {onRefresh && (
            <Button variant="outline" size="sm" onClick={onRefresh}>
              <RefreshCw className="mr-2 h-3.5 w-3.5" />
              Refrescar
            </Button>
          )}
        </div>

        <CardContent className="p-0">
          <div className="space-y-3">
            {/* Header row */}
            <div className="grid grid-cols-4 gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground md:grid-cols-[84px_1fr_1fr_72px_72px_152px_72px]">
              <span>Tipo</span>
              <span className="text-right">Compra</span>
              <span className="text-right">Venta</span>
              <span className="hidden md:flex md:justify-end">
                <span className="w-[72px] text-center">24h</span>
              </span>
              <span className="hidden md:flex md:justify-end">
                <span className="w-[72px] text-center">7d</span>
              </span>
              <span className="hidden md:block">
                <div className="flex justify-end gap-2">
                  <span className="w-[72px] text-center">30d</span>
                  <span className="w-[72px]" aria-hidden="true" />
                </div>
              </span>
              <span className="text-right">Spread</span>
            </div>

            {/* Rates */}
            {rates.map((rate) => (
              <div key={rate.type} className="grid grid-cols-4 items-center gap-2 text-sm md:grid-cols-[84px_1fr_1fr_72px_72px_152px_72px]">
                <div className="flex items-center gap-2">
                  <Badge className={cn("text-xs font-normal", getCategoryBadgeStyle())}>
                    {rate.label}
                  </Badge>
                </div>
                <span className="privacy-sensitive text-right font-mono text-income">${formatRate(rate.buy)}</span>
                <span className="privacy-sensitive text-right font-mono text-expense">${formatRate(rate.sell)}</span>

                <div className="hidden md:flex md:justify-end">
                  {sparklineByType[rate.type] && sparklineByType[rate.type].length > 0 ? (
                    (() => {
                      const dayChange = format24h(sparklineByType[rate.type])
                      if (!dayChange) return <span className="text-[10px] text-muted-foreground">-</span>
                      return (
                        <Badge className={cn("w-[72px] justify-center font-mono text-[11px] tabular-nums", getChangeBadgeStyle(dayChange.positive))}>
                          {`${dayChange.pct >= 0 ? "+" : ""}${dayChange.pct.toFixed(2)}%`}
                        </Badge>
                      )
                    })()
                  ) : (
                    <span className="text-[10px] text-muted-foreground">-</span>
                  )}
                </div>

                <div className="hidden md:flex md:justify-end">
                  {sparklineByType[rate.type] && sparklineByType[rate.type].length > 0 ? (
                    (() => {
                      const range7d = formatRange(sparklineByType[rate.type].slice(-7))
                      if (!range7d) return <span className="text-[10px] text-muted-foreground">-</span>
                      return (
                        <Badge
                          className={cn("w-[72px] justify-center font-mono text-[11px] tabular-nums", getChangeBadgeStyle(range7d.positive))}
                        >
                          {range7d.pct.toFixed(2)}%
                        </Badge>
                      )
                    })()
                  ) : (
                    <span className="text-[10px] text-muted-foreground">-</span>
                  )}
                </div>

                <div className="hidden md:flex md:justify-end">
                  {sparklineByType[rate.type] && sparklineByType[rate.type].length > 0 ? (
                    <div className="flex items-center justify-end gap-2">
                      {(() => {
                        const range = formatRange(sparklineByType[rate.type])
                        if (!range) return null
                        return (
                          <Badge
                            className={cn("w-[72px] justify-center font-mono text-[11px] tabular-nums", getChangeBadgeStyle(range.positive))}
                          >
                            {range.pct.toFixed(2)}%
                          </Badge>
                        )
                      })()}
                      <div className="flex h-8 w-[72px] items-center justify-center">
                        <div className="h-8 w-16">
                          <SparklineChart
                            data={sparklineByType[rate.type].map((value, index) => ({ value, date: String(index) }))}
                            color={(formatRange(sparklineByType[rate.type])?.positive ?? true) ? "#10b981" : "#ef4444"}
                            height={28}
                            emphasizeVariation
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-6 items-center text-[10px] text-muted-foreground">-</div>
                  )}
                </div>
                <span className="privacy-sensitive text-right font-mono text-muted-foreground">{formatRate(rate.spread)}</span>
              </div>
            ))}
          </div>

          {/* Calculated Averages */}
          {rates.length > 0 && (
            <div className="mt-4 border-t border-border pt-3">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-muted-foreground">Mediana compra</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">
                    ${formatRate(median(buyValues))}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Promedio compra</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">
                    ${formatRate(average(buyValues))}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Mediana venta</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">
                    ${formatRate(median(sellValues))}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Promedio venta</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">
                    ${formatRate(average(sellValues))}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Mediana spread</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">{formatRate(median(spreadValues))}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Promedio spread</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">{formatRate(average(spreadValues))}</p>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </div>
    </Card>
  )
}
