// Utilidades puras para suscripciones (sin "use server")
// Importable tanto desde Server Components como desde Client Components

import type { Subscription } from "@/lib/types"
import { getDatePartsInTZ } from "@/lib/date-utils"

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
 * Convierte un costo en ARS a su equivalente USD usando la cotización tarjeta
 * (las suscripciones en pesos son mayormente servicios extranjeros facturados
 * por tarjeta de crédito, así que ese es el tipo de cambio real aplicado).
 * Sin cotización disponible devuelve 0 en vez de una conversión inventada.
 */
export function arsToUsd(ars: number, tarjetaRate: number): number {
  if (!Number.isFinite(tarjetaRate) || tarjetaRate <= 0) return 0
  return ars / tarjetaRate
}

export interface ProjectionPoint {
  label: string
  year: number
  month: number
  base: number
  spike: number
  total: number
}

/**
 * Construye una proyección de 12 meses de costos de suscripción.
 * - base: costo fijo mensual (subs con period=monthly)
 * - spike: renovaciones no-mensuales que caen en ese mes
 * Las subs sin fecha de renovación se cuentan en unprojectedCount pero no se proyectan.
 */
/**
 * `ianaTimezone` is required rather than optional on purpose: an optional zone
 * that silently changes which month the projection starts in is the same
 * footgun TD-002 and TD-003 were about. There is one production caller, so
 * making every caller say which zone it means costs nothing. See TD-003.
 */
export function buildSubscriptionProjection(
  activeSubs: Subscription[],
  now: Date,
  tarjetaRate: number,
  ianaTimezone: string,
): { data: ProjectionPoint[]; unprojectedCount: number } {
  const parts = getDatePartsInTZ(now, ianaTimezone)
  const currentYear = parts.year
  const currentMonth = parts.month - 1 // getDatePartsInTZ is 1-indexed; Date is not

  const baseMonthlyCost = activeSubs
    .filter((s) => s.period === "monthly")
    .reduce((sum, s) => sum + (s.cost_usd || arsToUsd(s.cost_ars, tarjetaRate)), 0)

  const points: ProjectionPoint[] = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(currentYear, currentMonth + i, 1)
    const label = new Intl.DateTimeFormat("es-AR", { month: "short" }).format(d).replace(".", "")
    return { label, year: d.getFullYear(), month: d.getMonth(), base: baseMonthlyCost, spike: 0, total: baseMonthlyCost }
  })

  const windowStart = new Date(currentYear, currentMonth, 1)
  const windowEnd = new Date(currentYear, currentMonth + 12, 1)

  let unprojectedCount = 0

  for (const sub of activeSubs) {
    if (sub.period === "monthly" || sub.period === "free") continue

    const renewalValue = sub.renewal_at || sub.renewal_date
    if (!renewalValue) {
      unprojectedCount++
      continue
    }

    const cost = sub.cost_usd || arsToUsd(sub.cost_ars, tarjetaRate)

    // Normalizar a ISO timestamp para advancePeriod
    let ts: string
    if (renewalValue.includes("T")) {
      ts = renewalValue
    } else {
      // YYYY-MM-DD: extraer partes sin new Date(), convertir a mediodía local
      const parts = renewalValue.split("-")
      ts = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]), 12, 0, 0).toISOString()
    }

    let renewalDate = new Date(ts)

    // Avanzar hasta la primera renovación dentro de la ventana de 12 meses
    while (renewalDate < windowStart) {
      ts = advancePeriod(ts, sub.period)
      renewalDate = new Date(ts)
    }

    // Acumular todas las renovaciones dentro de la ventana
    while (renewalDate < windowEnd) {
      const idx = points.findIndex((p) => p.year === renewalDate.getFullYear() && p.month === renewalDate.getMonth())
      if (idx >= 0) {
        points[idx].spike += cost
        points[idx].total += cost
      }
      ts = advancePeriod(ts, sub.period)
      renewalDate = new Date(ts)
    }
  }

  return { data: points, unprojectedCount }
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
