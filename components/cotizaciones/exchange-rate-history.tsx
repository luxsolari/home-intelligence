"use client"

import { Card } from "@/components/ui/card"
import type { ExchangeRate } from "@/lib/types"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import { useTimeFormat } from "@/components/providers/time-format-context"

interface ExchangeRateHistoryProps {
  history: ExchangeRate[]
  className?: string
}

export function ExchangeRateHistory({ history, className }: ExchangeRateHistoryProps) {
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
          <h3 className="font-serif text-lg font-semibold">Historial de Cotizaciones</h3>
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
                    <div key={rate.id} className="space-y-2 rounded-md bg-muted/50 px-3 py-2">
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
