"use client"

import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ResponsiveContainer } from "recharts"
import { Card } from "@/components/ui/card"
import { Info } from "lucide-react"
import type { ProjectionPoint } from "@/lib/subscription-utils"

interface SubscriptionProjectionChartProps {
  data: ProjectionPoint[]
  baseMonthlyCost: number
  unprojectedCount: number
}

export function SubscriptionProjectionChart({ data, baseMonthlyCost, unprojectedCount }: SubscriptionProjectionChartProps) {
  const hasData = data.some((d) => d.total > 0)

  return (
    <Card className="p-4">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">Proyección de costos</p>
          <p className="text-xs text-muted-foreground">Próximos 12 meses · USD</p>
        </div>
        {unprojectedCount > 0 && (
          <div className="flex items-center gap-1.5 rounded-md bg-muted px-2 py-1">
            <Info className="h-3 w-3 shrink-0 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">
              {unprojectedCount} {unprojectedCount === 1 ? "suscripción" : "suscripciones"} sin fecha de renovación no{" "}
              {unprojectedCount === 1 ? "incluida" : "incluidas"}
            </p>
          </div>
        )}
      </div>

      {!hasData ? (
        <p className="py-8 text-center text-xs text-muted-foreground">Sin suscripciones activas para proyectar.</p>
      ) : (
        <div className="privacy-sensitive h-[160px]">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} margin={{ top: 8, right: 4, left: -24, bottom: 0 }} barSize={18}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border)" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fill: "var(--muted-foreground)" }}
              />
              <YAxis hide domain={[0, "auto"]} />
              <Tooltip
                cursor={{ fill: "var(--muted)", opacity: 0.4 }}
                content={({ active, payload, label }) => {
                  if (!active || !payload?.length) return null
                  const d = payload[0].payload as ProjectionPoint
                  return (
                    <div className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs shadow-xl">
                      <p className="mb-1 font-medium capitalize">{label}</p>
                      <p className="privacy-sensitive font-mono font-medium">${d.total.toFixed(2)} USD</p>
                      {d.spike > 0 && (
                        <p className="privacy-sensitive text-muted-foreground">
                          incl. ${d.spike.toFixed(2)} en renovaciones
                        </p>
                      )}
                    </div>
                  )
                }}
              />
              {baseMonthlyCost > 0 && (
                <ReferenceLine
                  y={baseMonthlyCost}
                  stroke="var(--muted-foreground)"
                  strokeDasharray="4 3"
                  strokeWidth={1}
                  strokeOpacity={0.6}
                />
              )}
              <Bar dataKey="base" stackId="cost" fill="#6366f1" fillOpacity={0.75} radius={[0, 0, 3, 3]} isAnimationActive={false} />
              <Bar dataKey="spike" stackId="cost" fill="#f59e0b" radius={[3, 3, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      )}

      {hasData && (
        <div className="mt-2 flex items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 rounded-sm bg-[#6366f1] opacity-75" />
            mensual
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-2 w-3 rounded-sm bg-[#f59e0b]" />
            renovaciones
          </span>
        </div>
      )}
    </Card>
  )
}
