import type { Subscription } from "@/lib/types"
import { getDatePartsInTZ, daysUntilDateOnly, normalizeDateOnly } from "@/lib/date-utils"


export const PERIOD_TO_MONTHLY_MULTIPLIER: Record<string, number> = {
  weekly:    52 / 12,  // ~4.33
  monthly:   1,
  bimestral: 1 / 2,   // cada 2 meses → 0.5
  quarterly: 1 / 3,
  biannual:  1 / 6,
  annual:    1 / 12,
  bi_anual:  1 / 24,  // cada 24 meses → ~0.042
  free:      0,
}

/** Unknown periods count as monthly. */
export function toMonthlyCost(cost: number, period: string): number {
  const multiplier = PERIOD_TO_MONTHLY_MULTIPLIER[period] ?? 1
  return cost * multiplier
}

/** No valid tarjeta rate means no USD estimate. */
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

/** Twelve-month projection: monthly base plus renewal spikes.
 * The explicit zone determines the starting month. */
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

    let ts: string
    if (renewalValue.includes("T")) {
      ts = renewalValue
    } else {
      const parts = renewalValue.split("-")
      ts = new Date(parseInt(parts[0]), parseInt(parts[1]) - 1, parseInt(parts[2]), 12, 0, 0).toISOString()
    }

    let renewalDate = new Date(ts)

    while (renewalDate < windowStart) {
      ts = advancePeriod(ts, sub.period)
      renewalDate = new Date(ts)
    }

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

/** Advance an ISO timestamp while preserving its billing day. */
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


export type MilestoneKind = "subscription" | "scheduled" | "dual_investment" | "veraz"

export interface Milestone {
  id: string
  kind: MilestoneKind
  label: string
  detail?: string
  /** YYYY-MM-DD. */
  date: string
  amountArs?: number
  amountUsd?: number
  href?: string
}


export type MilestoneProximity = "overdue" | "today" | "week" | "later"

export function getMilestoneProximity(date: string, today: string): MilestoneProximity {
  const days = daysUntilDateOnly(normalizeDateOnly(date), toLocalNoon(today))
  if (days === null) return "later"
  if (days < 0) return "overdue"
  if (days === 0) return "today"
  if (days <= 7) return "week"
  return "later"
}

/** Noon avoids local DST boundary shifts. */
function toLocalNoon(dateOnly: string): Date {
  const [year, month, day] = normalizeDateOnly(dateOnly).split("-").map(Number)
  return new Date(year, month - 1, day, 12, 0, 0, 0)
}


export function sortMilestones(items: Milestone[]): Milestone[] {
  return [...items].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1
    return a.label.localeCompare(b.label, "es")
  })
}

/** Include overdue milestones as well as those inside the window. */
export function withinWindow(items: Milestone[], today: string, days: number): Milestone[] {
  const now = toLocalNoon(today)
  return items.filter((item) => {
    const left = daysUntilDateOnly(normalizeDateOnly(item.date), now)
    if (left === null) return false
    return left <= days
  })
}


export const DEFAULT_MILESTONE_WINDOW_DAYS = 45

/** Filter before limiting so distant items cannot displace near ones. */
export function prepareMilestones(
  items: Milestone[],
  today: string,
  { days = DEFAULT_MILESTONE_WINDOW_DAYS, limit }: { days?: number; limit?: number } = {},
): Milestone[] {
  const ordered = sortMilestones(withinWindow(items, today, days))
  return limit === undefined ? ordered : ordered.slice(0, limit)
}
