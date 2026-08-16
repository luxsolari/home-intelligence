import type { ProjectionModel } from "./projections"

// Modo de presentación de la proyección: "ratio" dibuja la barra dividida,
// "amounts" muestra montos en pesos cuando no hay un 100% con sentido.
export type ProjectionSplitMode = "ratio" | "amounts"

export interface ProjectionSplitInput {
  isDegenerate: boolean
  savingsRate: number
  expenseRate: number
  savingsAmount: number
  expenseAmount: number
}

export interface ProjectionSplit {
  mode: ProjectionSplitMode
  // Porcentajes reales, sin clampear: las etiquetas muestran la cifra verdadera
  // (puede ser negativa al gastar de más, o mayor a 100).
  savingsPercent: number
  expensePercent: number
  // Anchos de la barra, clampeados a 0..100 y garantizados a sumar 100 en modo ratio.
  savingsBarWidth: number
  expenseBarWidth: number
  savingsAmount: number
  expenseAmount: number
}

export interface ProjectionChip {
  key: string
  label: string
}

const projectionModelChipLabel: Record<ProjectionModel, string> = {
  prorated_current: "EXTRAPOLACIÓN",
  actual_to_date: "SIN PROYECCIÓN",
  last_month: "MES ANTERIOR",
}

function clampPercent(value: number): number {
  if (Number.isNaN(value)) return 0
  return Math.min(Math.max(value, 0), 100)
}

export function resolveProjectionSplit(input: ProjectionSplitInput): ProjectionSplit {
  const base = {
    savingsPercent: input.savingsRate,
    expensePercent: input.expenseRate,
    savingsAmount: input.savingsAmount,
    expenseAmount: input.expenseAmount,
  }

  // Sin un ingreso proyectado con sentido no hay un 100% para dividir.
  if (input.isDegenerate) {
    return { ...base, mode: "amounts", savingsBarWidth: 0, expenseBarWidth: 0 }
  }

  // La barra se deriva solo de la tasa de ahorro: al ser complementarias por
  // construcción, derivar el gasto como el resto garantiza que sumen 100.
  const savingsBarWidth = clampPercent(input.savingsRate)

  return {
    ...base,
    mode: "ratio",
    savingsBarWidth,
    expenseBarWidth: 100 - savingsBarWidth,
  }
}

export function buildProjectionConfigChips(
  model: ProjectionModel,
  includesTransfers: boolean,
  includesScheduledExpenses: boolean,
): ProjectionChip[] {
  const chips: ProjectionChip[] = [
    { key: "model", label: projectionModelChipLabel[model] },
    { key: "transfers", label: includesTransfers ? "+TRANSF" : "SIN TRANSF" },
  ]

  // Sin proyección no hay gastos programados futuros que sumar.
  if (model !== "actual_to_date") {
    chips.push({ key: "scheduled", label: includesScheduledExpenses ? "+PROGRAM" : "SIN PROGRAM" })
  }

  return chips
}
