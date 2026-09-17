"use client"

import { LineChart, Line, ResponsiveContainer } from "recharts"

interface SparklineChartProps {
  data: Array<{ value: number; date?: string }>
  /** Trazo del sparkline. Por defecto hereda el color de texto del contenedor. */
  color?: string
  height?: number
  emphasizeVariation?: boolean
}

export function SparklineChart({ data, color = "currentColor", height = 40, emphasizeVariation = false }: SparklineChartProps) {
  if (!data || data.length === 0) {
    return (
      <div className="flex h-10 items-center justify-center text-[10px] text-muted-foreground">
        Sin datos
      </div>
    )
  }

  // Ensure we have at least 2 points for a line
  const chartData = data.length >= 2 ? data : [...data, ...data]

  const transformedData = emphasizeVariation
    ? (() => {
        const values = chartData.map((point) => point.value)
        const min = Math.min(...values)
        const max = Math.max(...values)
        const range = max - min

        // Keep flat series at midpoint; otherwise normalize into a visible vertical band.
        if (!Number.isFinite(range) || range === 0) {
          return chartData.map((point) => ({ ...point, value: 50 }))
        }

        return chartData.map((point) => ({
          ...point,
          value: 15 + ((point.value - min) / range) * 70,
        }))
      })()
    : chartData

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={transformedData} margin={{ top: 2, right: 2, left: -20, bottom: 2 }}>
        <Line
          type="monotone"
          dataKey="value"
          stroke={color}
          dot={false}
          strokeWidth={1.5}
          isAnimationActive={false}
        />
      </LineChart>
    </ResponsiveContainer>
  )
}
