"use server"

import { createClient } from "@/lib/supabase/server"
import { getSettingsMap } from "@/lib/actions/settings"
import { addDaysToDateOnly, addDaysToDateTime, daysUntilDateOnly, daysUntilDateTime, normalizeDateOnly } from "@/lib/date-utils"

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
  const now = new Date()

  // Load all settings at once for efficiency
  const settings = await getSettingsMap()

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
          ? daysUntilDateOnly(nextDateOnly, now)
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
            : daysUntilDateOnly(normalizeDateOnly(trialValue), now)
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
            : daysUntilDateOnly(normalizeDateOnly(renewalValue), now)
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
    const currentMonth = now.getMonth() + 1
    const currentYear = now.getFullYear()

    const { data: monthTransactions } = await supabase
      .from("transactions")
      .select("transaction_type, amount_ars")
      .eq("month", currentMonth)
      .eq("year", currentYear)

    if (monthTransactions && monthTransactions.length > 0) {
      let income = 0
      let expenses = 0
      for (const t of monthTransactions) {
        if (t.transaction_type === "income") income += Number(t.amount_ars)
        else if (t.transaction_type === "expense") expenses += Number(t.amount_ars)
      }

      if (expenses > income && income > 0) {
        const overBy = Math.round(((expenses - income) / income) * 100)
        notifications.push({
          id: "negative-balance",
          type: "urgent",
          title: "Balance mensual negativo",
          description: `Gastas ${overBy}% mas de lo que ingresaste este mes.`,
          href: "/balance-mensual",
          icon: "balance",
        })
      }
    }
  } catch {
    // Table may not exist yet
  }

  return notifications
}
