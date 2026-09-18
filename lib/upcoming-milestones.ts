import { daysUntilDateOnly, normalizeDateOnly } from "@/lib/date-utils"

/** Origen de un hito. El ícono y el destino del enlace dependen de esto. */
export type MilestoneKind = "subscription" | "scheduled" | "dual_investment" | "veraz"

export interface Milestone {
  id: string
  kind: MilestoneKind
  /** Qué es. Se muestra como texto principal. */
  label: string
  /** Contexto corto y opcional: categoría, cuenta, dirección de la inversión. */
  detail?: string
  /** Fecha del hito, siempre date-only. Las fuentes con timestamp se reducen a su día. */
  date: string
  /** Importe en pesos cuando el hito lo tiene. Veraz no tiene. */
  amountArs?: number
  /** Importe en dólares cuando la fuente es en esa moneda. */
  amountUsd?: number
  href?: string
}

/** Cuán cerca está un hito, para agrupar la lista sin repetir la fecha en cada fila. */
export type MilestoneProximity = "overdue" | "today" | "week" | "later"

export function getMilestoneProximity(date: string, today: string): MilestoneProximity {
  const days = daysUntilDateOnly(normalizeDateOnly(date), toLocalNoon(today))
  if (days === null) return "later"
  if (days < 0) return "overdue"
  if (days === 0) return "today"
  if (days <= 7) return "week"
  return "later"
}

/**
 * `daysUntilDateOnly` compara contra un `Date`. Se ancla al mediodía local para
 * que el cálculo no dependa de la hora a la que se mire la pantalla.
 */
function toLocalNoon(dateOnly: string): Date {
  const [year, month, day] = normalizeDateOnly(dateOnly).split("-").map(Number)
  return new Date(year, month - 1, day, 12, 0, 0, 0)
}

/**
 * Ordena por fecha y, dentro del mismo día, por origen y etiqueta, para que la
 * lista no cambie de orden entre renders con los mismos datos.
 */
export function sortMilestones(items: Milestone[]): Milestone[] {
  return [...items].sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1
    if (a.kind !== b.kind) return a.kind < b.kind ? -1 : 1
    return a.label.localeCompare(b.label, "es")
  })
}

/**
 * Deja los hitos que caen dentro de la ventana, más los ya vencidos, que siguen
 * importando justamente por estarlo.
 */
export function withinWindow(items: Milestone[], today: string, days: number): Milestone[] {
  const now = toLocalNoon(today)
  return items.filter((item) => {
    const left = daysUntilDateOnly(normalizeDateOnly(item.date), now)
    if (left === null) return false
    return left <= days
  })
}

/** Ventana por defecto del panel del resumen. */
export const DEFAULT_MILESTONE_WINDOW_DAYS = 45

/**
 * Prepara la lista para mostrar: recorta a la ventana, ordena y limita.
 * El recorte va antes que el límite para que un hito lejano no desplace a uno
 * cercano sólo por haber llegado primero.
 */
export function prepareMilestones(
  items: Milestone[],
  today: string,
  { days = DEFAULT_MILESTONE_WINDOW_DAYS, limit }: { days?: number; limit?: number } = {},
): Milestone[] {
  const ordered = sortMilestones(withinWindow(items, today, days))
  return limit === undefined ? ordered : ordered.slice(0, limit)
}
