"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { DollarSign, RefreshCw } from "lucide-react"
import { Button } from "@/components/ui/button"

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

export function ExchangeRatesPanel({ rates, lastUpdated, onRefresh }: ExchangeRatesPanelProps) {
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
                <Badge variant="outline" className="text-xs font-normal">
                  {rate.label}
                </Badge>
              </div>
              <span className="text-right font-mono">${formatRate(rate.buy)}</span>
              <span className="text-right font-mono">${formatRate(rate.sell)}</span>
              <span className="text-right font-mono text-muted-foreground">{formatRate(rate.spread)}</span>
            </div>
          ))}
        </div>

        {/* Calculated Averages */}
        {rates.length > 0 && (
          <div className="mt-4 border-t border-border pt-3">
            <div className="grid grid-cols-2 gap-4 text-xs">
              <div>
                <span className="text-muted-foreground">Mediana compra</span>
                <p className="font-mono text-sm font-medium">
                  ${formatRate(median(rates.map((r) => r.buy)))}
                </p>
              </div>
              <div>
                <span className="text-muted-foreground">Promedio compra</span>
                <p className="font-mono text-sm font-medium">
                  ${formatRate(rates.reduce((sum, r) => sum + r.buy, 0) / rates.length)}
                </p>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
