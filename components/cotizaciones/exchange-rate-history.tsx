"use client"

import { Card } from "@/components/ui/card"
import type { ExchangeRate } from "@/lib/types"
import { formatDateCompactAR } from "@/lib/utils"

interface ExchangeRateHistoryProps {
  history: ExchangeRate[]
}

export function ExchangeRateHistory({ history }: ExchangeRateHistoryProps) {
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

  const groupedByDate = history.reduce(
    (acc, rate) => {
      const dateKey = rate.recorded_at
      if (!acc[dateKey]) {
        acc[dateKey] = []
      }
      acc[dateKey].push(rate)
      return acc
    },
    {} as { [key: string]: ExchangeRate[] },
  )

  // Deduplicate: keep only the latest entry per rate_type per date
  // (history comes ordered by created_at DESC so the first occurrence is the latest)
  const deduplicatedByDate = Object.fromEntries(
    Object.entries(groupedByDate).map(([date, rates]) => {
      const seen = new Set<string>()
      return [date, rates.filter((r) => {
        if (seen.has(r.rate_type)) return false
        seen.add(r.rate_type)
        return true
      })]
    }),
  )

  const sortedDates = Object.keys(deduplicatedByDate).sort((a, b) => b.localeCompare(a))

  return (
    <Card className="p-6">
      <div className="space-y-4">
        <div>
          <h3 className="font-serif text-lg font-semibold">Historial de Cotizaciones</h3>
          <p className="text-sm text-muted-foreground">Últimas actualizaciones de cotizaciones</p>
        </div>

        <div className="space-y-4">
          {sortedDates.slice(0, 10).map((date) => {
            const rates = deduplicatedByDate[date]
            return (
              <div key={date} className="border-b border-border pb-4 last:border-0">
                <div className="mb-2 text-sm font-medium text-muted-foreground">
                  {formatDateCompactAR(date)}
                </div>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                  {rates.map((rate) => (
                    <div key={rate.id} className="space-y-2 rounded-md bg-muted/50 px-3 py-2">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-medium">{getRateLabel(rate.rate_type)}</span>
                          {rate.source === "api" && (
                            <span className="rounded bg-blue-100 px-1 py-0.5 text-[9px] font-medium text-blue-700 dark:bg-blue-900 dark:text-blue-300">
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
