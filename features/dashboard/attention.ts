"use server"

import { createClient } from "@/lib/supabase/server"
import { getSettingsMap, getHouseholdTimezone, getDataScope } from "@/features/settings/actions"
import { getCurrentProfile } from "@/features/people/profiles"
import { logServerError } from "@/lib/utils"
import {
  addDaysToDateOnly,
  addDaysToDateTime,
  daysUntilDateOnly,
  daysUntilDateTime,
  getDatePartsInTZ,
  getDateOnlyInTZ,
  isDateOnlyString,
  normalizeDateOnly,
  DEFAULT_TIMEZONE,
  DEFAULT_MILESTONE_WINDOW_DAYS,
  prepareMilestones,
  type Milestone,
} from "@/lib/date-utils"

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

async function loadResourceLabels(
  supabase: Awaited<ReturnType<typeof createClient>>,
  rows: Array<{ resource_type: string; resource_id: string }>,
): Promise<Map<string, string>> {
  const labels = new Map<string, string>()
  const transactionIds = [...new Set(rows.filter((row) => row.resource_type === "transaction").map((row) => row.resource_id))]
  const assetIds = [...new Set(rows.filter((row) => row.resource_type === "asset").map((row) => row.resource_id))]
  const subscriptionIds = [...new Set(rows.filter((row) => row.resource_type === "subscription").map((row) => row.resource_id))]
  const dualIds = [...new Set(rows.filter((row) => row.resource_type === "dual_investment").map((row) => row.resource_id))]

  const [transactions, assets, subscriptions, duals] = await Promise.all([
    transactionIds.length ? supabase.from("transactions").select("id, description").in("id", transactionIds) : Promise.resolve({ data: [] }),
    assetIds.length ? supabase.from("assets").select("id, name").in("id", assetIds) : Promise.resolve({ data: [] }),
    subscriptionIds.length ? supabase.from("subscriptions").select("id, service_name").in("id", subscriptionIds) : Promise.resolve({ data: [] }),
    dualIds.length ? supabase.from("dual_investments").select("id, source_asset_id").in("id", dualIds) : Promise.resolve({ data: [] }),
  ])

  for (const row of transactions.data ?? []) labels.set(`transaction:${row.id}`, row.description || "una transacción")
  for (const row of assets.data ?? []) labels.set(`asset:${row.id}`, row.name || "un activo")
  for (const row of subscriptions.data ?? []) labels.set(`subscription:${row.id}`, row.service_name || "una suscripción")

  const dualRows = duals.data ?? []
  const dualAssetIds = [...new Set(dualRows.map((row) => row.source_asset_id).filter((id): id is string => Boolean(id)))]
  const dualAssets = dualAssetIds.length
    ? await supabase.from("assets").select("id, name, ticker").in("id", dualAssetIds)
    : { data: [] }
  const assetLabelById = new Map((dualAssets.data ?? []).map((asset) => [asset.id, asset.ticker || asset.name]))
  for (const row of dualRows) {
    const sourceLabel = row.source_asset_id ? assetLabelById.get(row.source_asset_id) : null
    labels.set(`dual_investment:${row.id}`, sourceLabel ? `Inversión dual: ${sourceLabel}` : "una inversión dual")
  }

  return labels
}

export async function getNotifications(): Promise<AppNotification[]> {
  const supabase = await createClient()
  const notifications: AppNotification[] = []

  // 0. Resolved pending requests for current user
  try {
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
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
      const labels = await loadResourceLabels(supabase, [
        ...(unresolvedDeletions || []),
        ...(unresolvedEdits || []),
      ])

      for (const row of (unresolvedDeletions || [])) {
        const label = labels.get(`${row.resource_type}:${row.resource_id}`) || "un registro"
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
        const label = labels.get(`${row.resource_type}:${row.resource_id}`) || "un registro"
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

  // Use household dates; UTC can shift notification thresholds by a day.
  const timezone = await getHouseholdTimezone()
  const today = getDatePartsInTZ(now, timezone)

  // Check if specific notification types are disabled
  const verazEnabled = settings.notify_veraz !== "false"
  const subsEnabled = settings.notify_subscriptions !== "false"
  const ratesEnabled = settings.notify_rates !== "false"
  const balanceEnabled = settings.notify_balance !== "false"

  const verazInterval = parseInt(settings.veraz_interval_days || "90")
  const subAlertDays = parseInt(settings.subscription_alert_days || "7")

  const loadSubscriptions = async () => {
    try {
      const { data } = await supabase
        .from("subscriptions")
        .select("id, service_name, renewal_date, renewal_at, status, trial_end_date, trial_end_at")
        .neq("status", "inactivo")
      return data
    } catch { return null }
  }
  const loadLatestRate = async () => {
    try {
      const { data } = await supabase
        .from("exchange_rates")
        .select("recorded_at")
        .order("recorded_at", { ascending: false })
        .limit(1)
        .single()
      return data
    } catch { return null }
  }
  const loadMonthTransactions = async () => {
    try {
      const { data } = await supabase
        .from("transactions")
        .select("transaction_type, amount_ars")
        .eq("is_projected", false)
        .eq("month", today.month)
        .eq("year", today.year)
      return data
    } catch { return null }
  }
  const [subscriptions, latestRate, monthTransactions] = await Promise.all([
    subsEnabled ? loadSubscriptions() : Promise.resolve(null),
    ratesEnabled ? loadLatestRate() : Promise.resolve(null),
    balanceEnabled ? loadMonthTransactions() : Promise.resolve(null),
  ])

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
    if (subscriptions) {
      for (const sub of subscriptions) {
        // Trial ending soon
        const trialValue = sub.trial_end_at || sub.trial_end_date
        if (sub.status === "en_prueba" && trialValue) {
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
    const balanceThreshold = parseInt(settings.notify_balance_threshold || "0")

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
/** Resolve timestamps to the viewer's calendar day. */
function toDateOnly(value: string | null | undefined, timezone: string): string | null {
  if (!value) return null
  const trimmed = value.trim()
  if (!trimmed) return null
  if (isDateOnlyString(trimmed)) return normalizeDateOnly(trimmed)

  const parsed = new Date(trimmed)
  if (Number.isNaN(parsed.getTime())) return null
  return getDateOnlyInTZ(parsed, timezone)
}

/** Upcoming dates across subscriptions, scheduled transactions, duals, and Veraz. */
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

    // Apply the same data scope as the rest of Resumen.
    const scope = await getDataScope()
    const profile = scope === "mine" ? await getCurrentProfile() : null
    const scopeUserId = profile?.id ?? null

    const milestones: Milestone[] = []

    // 1. Renovaciones de suscripciones activas
    let subsQuery = supabase
      .from("subscriptions")
      .select("id, service_name, category, cost_ars, cost_usd, renewal_at, renewal_date, status")
      .neq("status", "inactivo")
    if (scopeUserId) subsQuery = subsQuery.eq("created_by", scopeUserId)

    // 2. Movimientos ya programados (Bola de Cristal)
    let projectedQuery = supabase
      .from("transactions")
      .select("id, description, amount_ars, transaction_date, transaction_type, category:categories(name)")
      .eq("is_projected", true)
      .gte("transaction_date", today)
      .lte("transaction_date", horizon)
    if (scopeUserId) projectedQuery = projectedQuery.eq("created_by", scopeUserId)

    // 3. Liquidaciones de inversiones duales abiertas
    let dualQuery = supabase
      .from("dual_investments")
      .select("id, direction, settlement_date, status, source_asset:assets!dual_investments_source_asset_id_fkey(name)")
      .eq("status", "open")
      .lte("settlement_date", horizon)
    if (scopeUserId) dualQuery = dualQuery.eq("created_by", scopeUserId)

    const [{ data: subs }, { data: projected }, { data: duals }] = await Promise.all([subsQuery, projectedQuery, dualQuery])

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

    // 4. Next Veraz check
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
