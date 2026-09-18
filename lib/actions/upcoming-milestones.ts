"use server"

import { createClient } from "@/lib/supabase/server"
import { getSettingsMap } from "@/lib/actions/settings"
import { getDataScope } from "@/lib/actions/data-scope"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { logServerError } from "@/lib/server-error-utils"
import {
  addDaysToDateOnly,
  getDateOnlyInTZ,
  isDateOnlyString,
  normalizeDateOnly,
  DEFAULT_TIMEZONE,
} from "@/lib/date-utils"
import {
  DEFAULT_MILESTONE_WINDOW_DAYS,
  prepareMilestones,
  type Milestone,
} from "@/lib/upcoming-milestones"

/**
 * Reduce cualquiera de las dos formas que guarda la aplicación —un date-only o
 * un timestamp— al día que le corresponde en la zona de quien mira. Sin esto un
 * vencimiento de las 22:00 caería un día antes o después según la zona.
 */
function toDateOnly(value: string | null | undefined, timezone: string): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (isDateOnlyString(trimmed)) return normalizeDateOnly(trimmed)

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return getDateOnlyInTZ(parsed, timezone)
}

/**
 * Los hitos que vienen: renovaciones, movimientos programados, liquidaciones de
 * inversiones duales y el chequeo de Veraz, en una sola lista ordenada por fecha.
 *
 * Es distinto de las notificaciones: aquéllas avisan de lo que reclama atención
 * ahora, esto muestra lo que se viene aunque no reclame nada.
 */
export async function getUpcomingMilestones(options?: {
  days?: number
  limit?: number
}): Promise<{ success: boolean; data: Milestone[]; error?: string }> {
  const days = options?.days ?? DEFAULT_MILESTONE_WINDOW_DAYS

  try {
    const supabase = await createClient()
    const settings = await getSettingsMap()
    const timezone = settings.user_timezone || DEFAULT_TIMEZONE
    const today = getDateOnlyInTZ(new Date(), timezone)
    const horizon = addDaysToDateOnly(today, days) ?? today

    // El alcance de datos vale acá igual que en el resto del resumen.
    const scope = await getDataScope()
    const profile = scope === "mine" ? await getCurrentProfile() : null
    const scopeUserId = profile?.id ?? null

    const milestones: Milestone[] = []

    // 1. Renovaciones de suscripciones activas
    let subsQuery = supabase
      .from("subscriptions")
      .select("id, service_name, category, cost_ars, cost_usd, renewal_at, renewal_date, status, is_active")
      .eq("is_active", true)
    if (scopeUserId) subsQuery = subsQuery.eq("created_by", scopeUserId)
    const { data: subs } = await subsQuery

    for (const sub of subs ?? []) {
      const date = toDateOnly(sub.renewal_at ?? sub.renewal_date, timezone)
      if (!date) continue
      milestones.push({
        id: `subscription-${sub.id}`,
        kind: "subscription",
        label: sub.service_name,
        detail: sub.category ?? undefined,
        date,
        amountArs: Number(sub.cost_ars) || undefined,
        amountUsd: Number(sub.cost_usd) || undefined,
        href: "/suscripciones",
      })
    }

    // 2. Movimientos ya programados (Bola de Cristal)
    let projectedQuery = supabase
      .from("transactions")
      .select("id, description, amount_ars, transaction_date, transaction_type, category:categories(name)")
      .eq("is_projected", true)
      .gte("transaction_date", today)
      .lte("transaction_date", horizon)
    if (scopeUserId) projectedQuery = projectedQuery.eq("created_by", scopeUserId)
    const { data: projected } = await projectedQuery

    for (const tx of projected ?? []) {
      const date = toDateOnly(tx.transaction_date, timezone)
      if (!date) continue
      const category = Array.isArray(tx.category) ? tx.category[0]?.name : (tx.category as { name?: string } | null)?.name
      milestones.push({
        id: `scheduled-${tx.id}`,
        kind: "scheduled",
        label: tx.description || "Movimiento programado",
        detail: category ?? undefined,
        date,
        amountArs: Number(tx.amount_ars) || undefined,
        href: "/proyecciones",
      })
    }

    // 3. Liquidaciones de inversiones duales abiertas
    let dualQuery = supabase
      .from("dual_investments")
      .select("id, direction, settlement_date, status, source_asset:assets!dual_investments_source_asset_id_fkey(name)")
      .eq("status", "open")
      .lte("settlement_date", horizon)
    if (scopeUserId) dualQuery = dualQuery.eq("created_by", scopeUserId)
    const { data: duals } = await dualQuery

    for (const dual of duals ?? []) {
      const date = toDateOnly(dual.settlement_date, timezone)
      if (!date) continue
      const asset = Array.isArray(dual.source_asset)
        ? dual.source_asset[0]?.name
        : (dual.source_asset as { name?: string } | null)?.name
      milestones.push({
        id: `dual-${dual.id}`,
        kind: "dual_investment",
        label: asset ? `Inversión dual · ${asset}` : "Inversión dual",
        detail: dual.direction === "sell_high" ? "Vender alto" : "Comprar bajo",
        date,
        href: "/activos",
      })
    }

    // 4. Próximo chequeo de Veraz
    const lastVeraz = toDateOnly(settings.ultimo_veraz, timezone)
    const verazInterval = Number.parseInt(settings.veraz_interval_days || "90", 10)
    if (lastVeraz && Number.isFinite(verazInterval)) {
      const nextVeraz = addDaysToDateOnly(lastVeraz, verazInterval)
      if (nextVeraz) {
        milestones.push({
          id: "veraz-next",
          kind: "veraz",
          label: "Chequeo de Veraz",
          detail: "Consulta gratuita",
          date: nextVeraz,
          href: "/configuracion",
        })
      }
    }

    return {
      success: true,
      data: prepareMilestones(milestones, today, { days, limit: options?.limit }),
    }
  } catch (error: unknown) {
    logServerError("Error fetching upcoming milestones:", error)
    return { success: false, data: [], error: "No se pudieron cargar los próximos hitos" }
  }
}
