"use client"

import { useMemo, useState } from "react"
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts"
import { Card } from "@/components/ui/display"
import { valuationChartPoint } from "@/features/investments/rules"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import type { ValuationSnapshotPoint } from "@/lib/types"
import { cn } from "@/lib/utils"
import { fmtArs, fmtUsd } from "./constants"

type Range = "30d" | "90d" | "1y" | "all"
type Currency = "usd" | "ars"

const RANGE_LABELS: Record<Range, string> = { "30d": "30D", "90d": "90D", "1y": "1A", all: "Todo" }
const RANGE_DAYS: Record<Range, number | null> = { "30d": 30, "90d": 90, "1y": 365, all: null }

interface ValuationChartProps {
  title: string
  data: ValuationSnapshotPoint[]
}

export function ValuationChart({ title, data }: ValuationChartProps) {
  const [range, setRange] = useState<Range>("90d")
  const [currency, setCurrency] = useState<Currency>("usd")

  const filtered = useMemo(() => {
    const days = RANGE_DAYS[range]
    if (days === null) return data
    const cutoff = new Date()
    cutoff.setDate(cutoff.getDate() - days)
    const cutoffStr = cutoff.toISOString().slice(0, 10)
    return data.filter((d) => d.recorded_at >= cutoffStr)
  }, [data, range])

  const chartData = useMemo(
    () =>
      filtered.map((point) => valuationChartPoint(point, currency)),
    [filtered, currency],
  )

  const fmt = currency === "usd" ? fmtUsd : fmtArs
  const hasEnoughData = data.length >= 2

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">{title}</p>
          <p className="text-xs text-muted-foreground">Valuación a lo largo del tiempo</p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex gap-1">
            {(["ars", "usd"] as Currency[]).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setCurrency(c)}
                className={cn(
                  "px-1.5 py-0.5 text-[10px] font-medium uppercase transition-colors",
                  currency === c ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {c}
              </button>
            ))}
          </div>
          <div className="flex gap-1">
            {(Object.keys(RANGE_LABELS) as Range[]).map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => setRange(r)}
                className={cn(
                  "px-1.5 py-0.5 text-[10px] font-medium transition-colors",
                  range === r ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {RANGE_LABELS[r]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {!hasEnoughData ? (
        <p className="py-8 text-center text-xs text-muted-foreground">
          El historial se arma a partir de hoy — todavía no hay suficientes días registrados para graficar.
        </p>
      ) : (
        <div className="privacy-sensitive h-[220px]">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={chartData} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="recorded_at"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                tickFormatter={(v: string) => formatDateOnlyCompactAR(v, { includeYear: false })}
                minTickGap={24}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
                domain={["auto", "auto"]}
                width={56}
                tickFormatter={(v: number) => (currency === "usd" ? `$${Math.round(v).toLocaleString("es-AR")}` : `${Math.round(v / 1000)}k`)}
              />
              <Tooltip
                cursor={{ stroke: "var(--muted-foreground)", strokeDasharray: "3 3" }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null
                  const point = payload[0].payload as ReturnType<typeof valuationChartPoint>
                  if (point.value == null) return null
                  return (
                    <div className="border border-foreground bg-background px-2.5 py-1.5 text-xs">
                      <p className="mb-1 font-medium">{formatDateOnlyCompactAR(label as string)}</p>
                      <p className="privacy-sensitive font-mono font-medium">{fmt(point.value)}</p>
                      {point.cost != null && (
                        <p className="privacy-sensitive text-muted-foreground">costo: {fmt(point.cost)}</p>
                      )}
                    </div>
                  )
                }}
              />
              <Line
                type="monotone"
                dataKey="value"
                stroke="var(--foreground)"
                strokeWidth={2}
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="cost"
                stroke="var(--muted-foreground)"
                strokeWidth={1}
                strokeDasharray="4 3"
                dot={false}
                isAnimationActive={false}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      )}

      {hasEnoughData && (
        <div className="mt-2 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 bg-foreground" />
            valor
          </span>
          {chartData.some((point) => point.cost != null) && <span className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-3 border-t border-dashed border-muted-foreground" />
            costo desplegado
          </span>}
        </div>
      )}
      {filtered.some((point) => point.cost_basis_known === false) && <p className="mt-2 text-xs text-muted-foreground">El costo no se grafica en los días con costo de adquisición desconocido.</p>}
      {filtered.some((point) => point.valuation_complete === false) && <p className="mt-2 text-xs text-muted-foreground">Los días sin una valuación completa aparecen como cortes en el gráfico.</p>}
    </Card>
  )
}
