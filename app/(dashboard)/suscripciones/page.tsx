import { Header } from "@/components/layout/header"
import { getSubscriptions, getSubscriptionCategories } from "@/lib/actions/subscriptions"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { getSetting } from "@/lib/actions/settings"
import { getLatestExchangeRates } from "@/lib/actions/exchange-rates"
import { SubscriptionForm } from "@/components/suscripciones/subscription-form"
import { SubscriptionsList } from "@/components/suscripciones/subscriptions-list"
import { MonthlyCommitmentCard } from "@/components/suscripciones/monthly-commitment-card"
import { SubscriptionProjectionChart } from "@/components/suscripciones/subscription-projection-chart"
import { Card } from "@/components/ui/card"
import { AlertCircle } from "lucide-react"
import { toMonthlyCost, buildSubscriptionProjection, arsToUsd } from "@/lib/subscription-utils"

export default async function SuscripcionesPage() {
  const [result, categoriesResult, profile, alertDaysSetting, exchangeRatesResult] = await Promise.all([
    getSubscriptions(),
    getSubscriptionCategories(),
    getCurrentProfile(),
    getSetting("subscription_alert_days"),
    getLatestExchangeRates(),
  ])

  if (!result.success || !result.data) {
    return (
      <div className="flex flex-col">
        <Header title="Suscripciones" subtitle="Gestiona tus servicios y suscripciones" />
        <div className="p-6">
          <Card className="border-red-200 bg-red-50 p-6 dark:border-red-900 dark:bg-red-950">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-red-600 dark:text-red-400" />
              <p className="text-red-900 dark:text-red-100">Error al cargar las suscripciones</p>
            </div>
          </Card>
        </div>
      </div>
    )
  }

  const subscriptions = result.data
  const categories = categoriesResult.data ?? []
  const isAdmin = profile?.role === "admin"
  const alertDays = alertDaysSetting ? parseInt(alertDaysSetting, 10) : 7

  const activeSubs = subscriptions.filter((s) => s.status === "activo" || s.status === "en_prueba")

  // Cotización tarjeta: las suscripciones en ARS son mayormente servicios extranjeros
  // facturados por tarjeta de crédito, así que ese es el tipo de cambio real aplicado.
  const tarjetaRate = exchangeRatesResult.success
    ? exchangeRatesResult.data.find((r) => r.rate_type === "usd_tarjeta")?.sell_rate ?? 0
    : 0

  // Costo mensual estimado: solo activas y en_prueba (excluye free, gratis, inactivo, etc.)
  const estimatedMonthlyCost = activeSubs
    .filter((s) => s.period !== "free")
    .reduce((sum, s) => sum + toMonthlyCost(s.cost_usd || arsToUsd(s.cost_ars, tarjetaRate), s.period), 0)

  // Compromiso mensual real: solo suscripciones de facturación mensual
  const monthlyOnlyCost = activeSubs
    .filter((s) => s.period === "monthly")
    .reduce((sum, s) => sum + (s.cost_usd || arsToUsd(s.cost_ars, tarjetaRate)), 0)

  // Suscripciones no-mensuales con vencimiento en el mes actual (año/mes del servidor)
  const now = new Date()
  const currentYear = now.getFullYear()
  const currentMonth = now.getMonth() // 0-indexed
  const annualsDueThisMonthCost = activeSubs
    .filter((s) => s.period !== "monthly" && s.period !== "free")
    .filter((s) => {
      const renewalValue = s.renewal_at || s.renewal_date
      if (!renewalValue) return false
      if (renewalValue.includes("T")) {
        const d = new Date(renewalValue)
        return d.getUTCFullYear() === currentYear && d.getUTCMonth() === currentMonth
      }
      // YYYY-MM-DD: extraer partes directamente sin new Date()
      const parts = renewalValue.split("-")
      return parseInt(parts[0]) === currentYear && parseInt(parts[1]) - 1 === currentMonth
    })
    .reduce((sum, s) => sum + (s.cost_usd || arsToUsd(s.cost_ars, tarjetaRate)), 0)

  const trialCount = subscriptions.filter((s) => s.status === "en_prueba").length

  const { data: projectionData, unprojectedCount } = buildSubscriptionProjection(activeSubs, now, tarjetaRate)

  return (
    <div className="flex flex-1 flex-col">
      <Header title="Suscripciones" subtitle="Gestiona tus servicios y suscripciones">
        <SubscriptionForm categories={categories} isAdmin={isAdmin} />
      </Header>

      <div className="flex-1 space-y-6 p-6">
        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          <MonthlyCommitmentCard monthlyOnlyCost={monthlyOnlyCost} annualsDueThisMonthCost={annualsDueThisMonthCost} />
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Promedio mensual</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                ${estimatedMonthlyCost.toFixed(2)} <span className="text-sm font-normal text-muted-foreground">USD/mes</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">En Prueba</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                {trialCount} <span className="text-sm font-normal text-muted-foreground">servicios</span>
              </p>
            </div>
          </Card>
        </div>

        {/* Proyección de costos */}
        <SubscriptionProjectionChart
          data={projectionData}
          baseMonthlyCost={monthlyOnlyCost}
          unprojectedCount={unprojectedCount}
        />

        <SubscriptionsList
          subscriptions={subscriptions}
          categories={categories}
          isAdmin={isAdmin}
          alertDays={alertDays}
        />
      </div>
    </div>
  )
}
