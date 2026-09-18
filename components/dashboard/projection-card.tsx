"use client"

import { useTransition } from "react"
import { TrendingDown, CircleHelp, Loader2 } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import {
  buildProjectionConfigChips,
  resolveProjectionSplit,
  type ProjectionSplit,
} from "@/lib/kpi-projection-display"
import { upsertSetting } from "@/lib/actions/settings"
import type { ProjectionModel } from "@/lib/projections"

/** Orden en que la ficha del modelo recorre las tres opciones. */
const MODEL_CYCLE: ProjectionModel[] = ["prorated_current", "actual_to_date", "last_month"]

const CHIP_HINT: Record<string, string> = {
  model: "Cambiar el modelo de proyección",
  transfers: "Incluir o excluir las transferencias que impactan balance",
  scheduled: "Incluir o excluir los gastos programados",
}

interface ProjectionCardProps {
  projectionModel: ProjectionModel
  projectionIncludesTransfers: boolean
  projectionIncludesScheduledExpenses: boolean
  projectedIsDegenerate: boolean
  actualIsDegenerate: boolean
  savingsRateProjected: number
  projectedExpenseRate: number
  savingsRateActual: number
  currentExpenseRate: number
  projectedSavingsAmount: number
  projectedExpenses: number
  actualSavingsAmount: number
  actualExpensesForProjection: number
}

const formatCurrency = (value: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)

const formatPercent = (value: number) => `${value.toFixed(2)}%`

// Explicación del modelo activo para el tooltip: qué representa cada uno de
// los tres modelos posibles de proyección.
const projectionModelExplanation: Record<ProjectionModel, string> = {
  prorated_current: "Extrapolación mensual: toma el ritmo de ingresos y gastos de lo que va del mes y lo proyecta al mes completo",
  actual_to_date: "Sin proyección: muestra solo los montos reales ocurridos hasta hoy, sin estimar el resto del mes",
  last_month: "Mes anterior: usa el resultado del mes anterior como estimación de cierre",
}

// Barra dividida ahorro/gasto. En modo "amounts" no hay 100% que dividir,
// así que se muestran los montos en pesos en su lugar.
function SplitBar({
  split,
  height,
  labeled,
}: {
  split: ProjectionSplit
  height: "thick" | "thin"
  // Cuando la fila no tiene ya una etiqueta visible propia (como el bloque
  // "A la fecha"), agrega etiquetas para lectores de pantalla.
  labeled?: boolean
}) {
  if (split.mode === "amounts") {
    return (
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span
          className={cn(
            "privacy-sensitive font-mono",
            split.savingsAmount < 0 ? "text-expense" : "text-income",
          )}
        >
          {labeled && <span className="sr-only">Ahorro: </span>}
          {formatCurrency(split.savingsAmount)}
        </span>
        <span
          className={cn(
            "privacy-sensitive font-mono",
            split.expenseAmount < 0 ? "text-income" : "text-expense",
          )}
        >
          {labeled && <span className="sr-only">Gasto: </span>}
          {formatCurrency(split.expenseAmount)}
        </span>
      </div>
    )
  }

  return (
    <div
      className={cn(
        "privacy-sensitive flex w-full overflow-hidden bg-muted",
        height === "thick" ? "h-2" : "h-1",
      )}
      role="presentation"
    >
      <div className="bg-income" style={{ width: `${split.savingsBarWidth}%` }} />
      <div className="bg-expense" style={{ width: `${split.expenseBarWidth}%` }} />
    </div>
  )
}

export function ProjectionCard({
  projectionModel,
  projectionIncludesTransfers,
  projectionIncludesScheduledExpenses,
  projectedIsDegenerate,
  actualIsDegenerate,
  savingsRateProjected,
  projectedExpenseRate,
  savingsRateActual,
  currentExpenseRate,
  projectedSavingsAmount,
  projectedExpenses,
  actualSavingsAmount,
  actualExpensesForProjection,
}: ProjectionCardProps) {
  const projectedSplit = resolveProjectionSplit({
    isDegenerate: projectedIsDegenerate,
    savingsRate: savingsRateProjected,
    expenseRate: projectedExpenseRate,
    savingsAmount: projectedSavingsAmount,
    expenseAmount: projectedExpenses,
  })

  const actualSplit = resolveProjectionSplit({
    isDegenerate: actualIsDegenerate,
    savingsRate: savingsRateActual,
    expenseRate: currentExpenseRate,
    savingsAmount: actualSavingsAmount,
    expenseAmount: actualExpensesForProjection,
  })

  const chips = buildProjectionConfigChips(
    projectionModel,
    projectionIncludesTransfers,
    projectionIncludesScheduledExpenses,
  )

  // La preferencia se guarda por persona: `upsertSetting` escribe en
  // `user_settings` y revalida, así que el servidor vuelve a proyectar con el
  // valor nuevo. El valor del hogar sigue siendo el predeterminado de quien no
  // lo haya tocado.
  const [pending, startTransition] = useTransition()

  function toggleChip(key: string) {
    startTransition(async () => {
      if (key === "model") {
        const next = MODEL_CYCLE[(MODEL_CYCLE.indexOf(projectionModel) + 1) % MODEL_CYCLE.length]
        await upsertSetting("projection_model", next)
        return
      }
      if (key === "transfers") {
        await upsertSetting("projection_include_transfers", projectionIncludesTransfers ? "false" : "true")
        return
      }
      if (key === "scheduled") {
        await upsertSetting(
          "projection_include_scheduled_expenses",
          projectionIncludesScheduledExpenses ? "false" : "true",
        )
      }
    })
  }

  const tooltipText = `Estimación de cierre de mes: ahorro e ingreso proyectados contra gasto proyectado. ${
    projectionModelExplanation[projectionModel]
  }. Para esta proyección, ${
    projectionIncludesTransfers
      ? "se incluyen todas las transferencias que impactan balance excepto a ahorros"
      : "no se incluyen transferencias"
  }${
    projectionModel !== "actual_to_date"
      ? projectionIncludesScheduledExpenses
        ? ", y se incluyen los gastos programados futuros"
        : ", y no se incluyen los gastos programados futuros"
      : ""
  }. La barra fina muestra el mismo reparto con los valores reales a la fecha. Cuando el ingreso proyectado es insuficiente para expresar un porcentaje con sentido, se muestran los montos en pesos en su lugar.`

  return (
    <Card className="border border-border h-full flex flex-col">
      <CardContent className="p-4 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <span className="leading-tight">Proyección de cierre</span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" aria-label="Info" className="inline-flex">
                    <CircleHelp className="h-3 w-3 text-muted-foreground/80" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6} className="max-w-72 text-[11px] leading-relaxed">
                  {tooltipText}
                </TooltipContent>
              </Tooltip>
            </div>

            <div className="space-y-1.5">
              <SplitBar split={projectedSplit} height="thick" />
              {projectedSplit.mode === "ratio" && (
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={cn(
                      "privacy-sensitive whitespace-nowrap font-mono text-2xl font-bold tracking-tight tabular-nums",
                      projectedSplit.savingsPercent < 0 ? "text-expense" : "text-income",
                    )}
                  >
                    {formatPercent(projectedSplit.savingsPercent)}
                  </span>
                  <span
                    className={cn(
                      "privacy-sensitive font-mono text-sm [font-variant-numeric:tabular-nums] whitespace-nowrap",
                      projectedSplit.expensePercent < 0 ? "text-income" : "text-expense",
                    )}
                  >
                    {formatPercent(projectedSplit.expensePercent)}
                  </span>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-2 text-[10px] uppercase tracking-wide text-muted-foreground">
                <span>Ahorro</span>
                <span>Gasto</span>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">A la fecha</span>
              <SplitBar split={actualSplit} height="thin" labeled />
              {actualSplit.mode === "ratio" && (
                <div className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span
                    className={cn(
                      "privacy-sensitive font-mono [font-variant-numeric:tabular-nums]",
                      actualSplit.savingsPercent < 0 ? "text-expense" : "text-income",
                    )}
                  >
                    <span className="sr-only">Ahorro: </span>
                    {formatPercent(actualSplit.savingsPercent)}
                  </span>
                  <span
                    className={cn(
                      "privacy-sensitive font-mono [font-variant-numeric:tabular-nums]",
                      actualSplit.expensePercent < 0 ? "text-income" : "text-expense",
                    )}
                  >
                    <span className="sr-only">Gasto: </span>
                    {formatPercent(actualSplit.expensePercent)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1 pt-1">
              {chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => toggleChip(chip.key)}
                  disabled={pending}
                  title={CHIP_HINT[chip.key]}
                  aria-label={`${CHIP_HINT[chip.key] ?? chip.label}. Ahora: ${chip.label}`}
                  className="border border-border px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-muted-foreground transition-colors hover:border-foreground hover:text-foreground focus-visible:border-foreground focus-visible:text-foreground disabled:opacity-40"
                >
                  {chip.label}
                </button>
              ))}
              {pending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
            </div>
          </div>

          <div className="flex h-10 w-10 shrink-0 items-center justify-center bg-muted text-muted-foreground">
            <TrendingDown className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
