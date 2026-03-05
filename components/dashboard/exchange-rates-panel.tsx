"use client"

import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { RefreshCw, Wifi, Clock } from "lucide-react"
import { Button } from "@/components/ui/button"
import { getCategoryBadgeStyle, cn } from "@/lib/utils"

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

export function ExchangeRatesPanel({ rates, lastUpdated, onRefresh }: ExchangeRatesPanelProps) {
  const buyValues = rates.map((rate) => rate.buy)
  const sellValues = rates.map((rate) => rate.sell)
  const spreadValues = rates.map((rate) => rate.spread)

  const formatRate = (value: number) => {
    return new Intl.NumberFormat("es-AR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  return (
    <Card className="p-6">
      <div className="space-y-4">
        {/* Header -- matches CryptoPricesPanel style */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Wifi className="h-4 w-4 text-income" />
            <div>
              <h3 className="font-serif text-lg font-semibold">Dólar en Vivo</h3>
              <p className="text-sm text-muted-foreground">
                Datos de dolarapi.com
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
            <div className="grid grid-cols-4 gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <span>Tipo</span>
              <span className="text-right">Compra</span>
              <span className="text-right">Venta</span>
              <span className="text-right">Spread</span>
            </div>

            {/* Rates */}
            {rates.map((rate) => (
              <div key={rate.type} className="grid grid-cols-4 items-center gap-2 text-sm">
                <div className="flex items-center gap-2">
                  <Badge className={cn("text-xs font-normal", getCategoryBadgeStyle())}>
                    {rate.label}
                  </Badge>
                </div>
                <span className="privacy-sensitive text-right font-mono text-income">${formatRate(rate.buy)}</span>
                <span className="privacy-sensitive text-right font-mono text-expense">${formatRate(rate.sell)}</span>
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
