"use client"

import { LineChart, Line, ResponsiveContainer } from "recharts"

interface SparklineChartProps {
  data: Array<{ value: number; date?: string }>
  color?: string
  height?: number
}

export function SparklineChart({ data, color = "#10b981", height = 40 }: SparklineChartProps) {
  if (!data || data.length === 0) {
    return (
      <div className="flex h-10 items-center justify-center text-[10px] text-muted-foreground">
        Sin datos
      </div>
    )
  }

  // Ensure we have at least 2 points for a line
  const chartData = data.length >= 2 ? data : [...data, ...data]

  return (
    <ResponsiveContainer width="100%" height={height}>
      <LineChart data={chartData} margin={{ top: 2, right: 2, left: -20, bottom: 2 }}>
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
