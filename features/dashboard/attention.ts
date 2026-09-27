"use server"

import { createClient } from "@/lib/supabase/server"
import { getSettingsMap, getHouseholdTimezone } from "@/features/settings/actions"
import { getDataScope } from "@/features/settings/scope"
import { getCurrentProfile } from "@/features/people/profiles"
import { logServerError } from "@/lib/server-error-utils"
import {
  addDaysToDateOnly, addDaysToDateTime, daysUntilDateOnly, daysUntilDateTime,
  getDatePartsInTZ, getDateOnlyInTZ, isDateOnlyString, normalizeDateOnly, DEFAULT_TIMEZONE,
} from "@/lib/date-utils"
import { DEFAULT_MILESTONE_WINDOW_DAYS, prepareMilestones, type Milestone } from "@/lib/schedule-utils"

// Current alerts
export interface AppNotification {
  id: string
  type: "warning" | "info" | "urgent"
  title: string
  description: string
  href?: string
  icon: "veraz" | "subscription" | "exchange" | "balance" | "trial" | "inbox"
  persistentDismiss?: {
    requestId: string
    requestType: "deletion" | "edit"
  }
}

export async function getNotifications(): Promise<AppNotification[]> {
  const supabase = await createClient()
  const notifications: AppNotification[] = []

  // 0. Resolved pending requests for current user
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      // Fetch resource labels helper
      async function getResourceLabel(
        resourceType: string,
        resourceId: string,
      ): Promise<string> {
        if (resourceType === "transaction") {
          const { data } = await supabase.from("transactions").select("description").eq("id", resourceId).single()
          return data?.description || "una transacción"
        }
        if (resourceType === "asset") {
          const { data } = await supabase.from("assets").select("name").eq("id", resourceId).single()
          return data?.name || "un activo"
        }
        if (resourceType === "subscription") {
          const { data } = await supabase.from("subscriptions").select("service_name").eq("id", resourceId).single()
          return data?.service_name || "una suscripción"
        }
        if (resourceType === "dual_investment") {
          const { data: di } = await supabase.from("dual_investments").select("source_asset_id").eq("id", resourceId).single()
          if (di?.source_asset_id) {
            const { data: asset } = await supabase.from("assets").select("name, ticker").eq("id", di.source_asset_id).single()
            const label = asset?.ticker || asset?.name
            if (label) return `Inversión dual: ${label}`
          }
          return "una inversión dual"
        }
        return "un registro"
      }

      const RESOURCE_ROUTE: Record<string, string> = {
        transaction: "/transacciones",
        subscription: "/suscripciones",
        asset: "/activos",
        dual_investment: "/activos",
      }

      const [{ data: unresolvedDeletions }, { data: unresolvedEdits }] = await Promise.all([
        supabase
          .from("pending_deletions")
          .select("id, resource_type, resource_id, status, resolved_at")
          .eq("requested_by", user.id)
          .in("status", ["approved", "rejected"])
          .is("member_notified_at", null),
        supabase
          .from("pending_edits")
          .select("id, resource_type, resource_id, status, resolved_at")
          .eq("requested_by", user.id)
          .in("status", ["approved", "rejected"])
          .is("member_notified_at", null),
      ])

      for (const row of (unresolvedDeletions || [])) {
        const label = await getResourceLabel(row.resource_type, row.resource_id)
        const approved = row.status === "approved"
        notifications.push({
          id: `deletion-resolved-${row.id}`,
          type: approved ? "info" : "warning",
          title: approved ? "Solicitud aprobada" : "Solicitud rechazada",
          description: `Tu solicitud de eliminación de "${label}" fue ${approved ? "aprobada" : "rechazada"}.`,
          href: RESOURCE_ROUTE[row.resource_type],
          icon: "inbox",
          persistentDismiss: { requestId: row.id, requestType: "deletion" },
        })
      }

      for (const row of (unresolvedEdits || [])) {
        const label = await getResourceLabel(row.resource_type, row.resource_id)
        const approved = row.status === "approved"
        notifications.push({
          id: `edit-resolved-${row.id}`,
          type: approved ? "info" : "warning",
          title: approved ? "Edición aprobada" : "Edición rechazada",
          description: `Tu solicitud de edición de "${label}" fue ${approved ? "aprobada" : "rechazada"}.`,
          href: RESOURCE_ROUTE[row.resource_type],
          icon: "inbox",
          persistentDismiss: { requestId: row.id, requestType: "edit" },
        })
      }
    }
  } catch {
    // Table may not have column yet
  }

  const now = new Date()

  // Load all settings at once for efficiency
  const settings = await getSettingsMap()

  // "Hoy" y "este mes" son los del hogar, no los del servidor: en UTC las
  // últimas tres horas de cada día ya pertenecen al siguiente, lo que corría
  // los umbrales de notificación un día. Ver TD-003.
  const timezone = await getHouseholdTimezone()
  const today = getDatePartsInTZ(now, timezone)

  // Check if specific notification types are disabled
  const verazEnabled = settings.notify_veraz !== "false"
  const subsEnabled = settings.notify_subscriptions !== "false"
  const ratesEnabled = settings.notify_rates !== "false"
  const balanceEnabled = settings.notify_balance !== "false"

  const verazInterval = parseInt(settings.veraz_interval_days || "90")
  const subAlertDays = parseInt(settings.subscription_alert_days || "7")

  // 1. Check Veraz
  if (verazEnabled) try {
    const lastVerazRaw = settings.ultimo_veraz
    if (lastVerazRaw) {
      const isDateTime = typeof lastVerazRaw === "string" && lastVerazRaw.includes("T")
      const nextDateTime = isDateTime ? addDaysToDateTime(lastVerazRaw, verazInterval) : null
      const nextDateOnly = !isDateTime ? addDaysToDateOnly(normalizeDateOnly(lastVerazRaw), verazInterval) : null
      const daysUntil = nextDateTime
        ? daysUntilDateTime(nextDateTime.toISOString(), now)
        : nextDateOnly
          ? daysUntilDateOnly(nextDateOnly, now, timezone)
          : null

      if (daysUntil !== null && daysUntil <= 0) {
        notifications.push({
          id: "veraz-overdue",
          type: "urgent",
          title: "Veraz gratuito disponible",
          description: `Ya pasaron los ${verazInterval} dias desde tu ultimo chequeo. Consulta gratis disponible.`,
          href: "/",
          icon: "veraz",
        })
      } else if (daysUntil !== null && daysUntil <= 14) {
        notifications.push({
          id: "veraz-soon",
          type: "warning",
          title: `Veraz en ${daysUntil} dias`,
          description: `Tu proximo chequeo gratuito es en ${daysUntil} dias.`,
          href: "/",
          icon: "veraz",
        })
      }
    }
  } catch {
    // Settings table may not exist yet
  }

  // 2. Check subscriptions nearing renewal
  if (subsEnabled) try {
    const { data: subscriptions } = await supabase
      .from("subscriptions")
      .select("id, service_name, renewal_date, renewal_at, is_trial, trial_end_date, trial_end_at, is_active")
      .eq("is_active", true)

    if (subscriptions) {
      for (const sub of subscriptions) {
        // Trial ending soon
        const trialValue = sub.trial_end_at || sub.trial_end_date
        if (sub.is_trial && trialValue) {
          const daysLeft = trialValue.includes("T")
            ? daysUntilDateTime(trialValue, now)
            : daysUntilDateOnly(normalizeDateOnly(trialValue), now, timezone)
          if (daysLeft !== null && daysLeft <= 3 && daysLeft >= 0) {
            notifications.push({
              id: `trial-${sub.id}`,
              type: "urgent",
              title: `Prueba de ${sub.service_name} termina${daysLeft === 0 ? " hoy" : ` en ${daysLeft}d`}`,
              description: `Decidir si continuar o cancelar antes de que se cobre.`,
              href: "/suscripciones",
              icon: "trial",
            })
          }
        }

        // Renewal soon
        const renewalValue = sub.renewal_at || sub.renewal_date
        if (renewalValue) {
          const daysLeft = renewalValue.includes("T")
            ? daysUntilDateTime(renewalValue, now)
            : daysUntilDateOnly(normalizeDateOnly(renewalValue), now, timezone)
          if (daysLeft !== null && daysLeft <= subAlertDays && daysLeft >= 0) {
            notifications.push({
              id: `renewal-${sub.id}`,
              type: "info",
              title: `${sub.service_name} renueva${daysLeft === 0 ? " hoy" : ` en ${daysLeft}d`}`,
              description: `Cobro automatico programado.`,
              href: "/suscripciones",
              icon: "subscription",
            })
          }
        }
      }
    }
  } catch {
    // Table may not exist yet
  }

  // 3. Check if exchange rates are outdated (>2 days old)
  if (ratesEnabled) try {
    const { data: latestRate } = await supabase
      .from("exchange_rates")
      .select("recorded_at")
      .order("recorded_at", { ascending: false })
      .limit(1)
      .single()

    if (latestRate) {
      const lastRecorded = new Date(latestRate.recorded_at)
      const daysSince = Math.floor((now.getTime() - lastRecorded.getTime()) / (1000 * 60 * 60 * 24))
      if (daysSince >= 2) {
        notifications.push({
          id: "rates-outdated",
          type: "warning",
          title: "Cotizaciones desactualizadas",
          description: `Ultima actualizacion hace ${daysSince} dias. Sincroniza desde la API.`,
          href: "/cotizaciones",
          icon: "exchange",
        })
      }
    } else {
      notifications.push({
        id: "rates-missing",
        type: "info",
        title: "Sin cotizaciones cargadas",
        description: "Carga las cotizaciones del dolar para empezar a trackear.",
        href: "/cotizaciones",
        icon: "exchange",
      })
    }
  } catch {
    // Table may not exist yet
  }

  // 4. Check if current month has negative balance
  if (balanceEnabled) try {
    const currentMonth = today.month
    const currentYear = today.year
    const balanceThreshold = parseInt(settings.notify_balance_threshold || "0")

    const { data: monthTransactions } = await supabase
      .from("transactions")
      .select("transaction_type, amount_ars")
      .eq("is_projected", false)
      .eq("month", currentMonth)
      .eq("year", currentYear)

    if (monthTransactions && monthTransactions.length > 0) {
      let income = 0
      let expenses = 0
      for (const t of monthTransactions) {
        if (t.transaction_type === "income") income += Number(t.amount_ars)
        else if (t.transaction_type === "expense") expenses += Number(t.amount_ars)
      }

      const balance = income - expenses
      if (balance < -balanceThreshold) {
        const deficit = Math.round(Math.abs(balance))
        const formatted = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", maximumFractionDigits: 0 }).format(deficit)
        notifications.push({
          id: "negative-balance",
          type: "urgent",
          title: "Balance mensual negativo",
          description: `Gastas ${formatted} mas de lo que ingresaste este mes.`,
          href: "/balances?tab=mensual",
          icon: "balance",
        })
      }
    }
  } catch {
    // Table may not exist yet
  }

  return notifications
}

export async function dismissRequestNotification(
  requestId: string,
  requestType: "deletion" | "edit",
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: "No autenticado" }

    const table = requestType === "deletion" ? "pending_deletions" : "pending_edits"
    const { error } = await supabase
      .from(table)
      .update({ member_notified_at: new Date().toISOString() })
      .eq("id", requestId)
      .eq("requested_by", user.id) // members can only dismiss their own

    if (error) throw error
    return { success: true }
  } catch (error) {
    return { success: false, error: error instanceof Error ? error.message : "Error desconocido" }
  }
}

// Upcoming events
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
