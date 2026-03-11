// Utilidades puras para suscripciones (sin "use server")
// Importable tanto desde Server Components como desde Client Components

/** Multiplicador mensual por período de facturación */
export const PERIOD_TO_MONTHLY_MULTIPLIER: Record<string, number> = {
  weekly:    52 / 12,  // ~4.33 (compatibilidad con datos existentes)
  monthly:   1,
  bimestral: 1 / 2,   // cada 2 meses → 0.5
  quarterly: 1 / 3,
  biannual:  1 / 6,
  annual:    1 / 12,
  bi_anual:  1 / 24,  // cada 24 meses → ~0.042
  free:      0,
}

/**
 * Normaliza el costo de una suscripción a su equivalente mensual.
 * Períodos desconocidos se tratan como mensuales (×1).
 */
export function toMonthlyCost(cost: number, period: string): number {
  const multiplier = PERIOD_TO_MONTHLY_MULTIPLIER[period] ?? 1
  return cost * multiplier
}

/**
 * Avanza una fecha ISO timestamptz por el período dado.
 * Preserva el día de facturación original (Option A: billing calendar).
 * SEGURO: recibe ISO timestamp completo, nunca bare YYYY-MM-DD.
 */
export function advancePeriod(isoTimestamp: string, period: string): string {
  const date = new Date(isoTimestamp)

  switch (period) {
    case "weekly":
      date.setDate(date.getDate() + 7)
      break
    case "monthly":
      date.setMonth(date.getMonth() + 1)
      break
    case "bimestral":
      date.setMonth(date.getMonth() + 2)
      break
    case "quarterly":
      date.setMonth(date.getMonth() + 3)
      break
    case "biannual":
      date.setMonth(date.getMonth() + 6)
      break
    case "annual":
      date.setFullYear(date.getFullYear() + 1)
      break
    case "bi_anual":
      date.setFullYear(date.getFullYear() + 2)
      break
    case "free":
    default:
      console.warn(`[subscription-utils] advancePeriod: período desconocido "${period}", avanzando +30d`)
      date.setDate(date.getDate() + 30)
      break
  }

  return date.toISOString()
}
