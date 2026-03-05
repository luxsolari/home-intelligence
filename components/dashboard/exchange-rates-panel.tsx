"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { DollarSign, RefreshCw } from "lucide-react"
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
    <Card className="border border-border">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <div className="flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-muted-foreground" />
          <CardTitle className="font-serif text-base font-bold">Cotizaciones Dólar</CardTitle>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground">{lastUpdated}</span>
          {onRefresh && (
            <Button variant="ghost" size="icon" className="h-6 w-6" onClick={onRefresh}>
              <RefreshCw className="h-3 w-3" />
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent className="pt-0">
        <div className="space-y-3">
          {/* Header */}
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
    </Card>
  )
}
