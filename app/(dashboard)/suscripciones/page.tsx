import { Header } from "@/components/layout/header"
import { getSubscriptions, getSubscriptionCategories } from "@/features/subscriptions/actions"
import { getCurrentProfile } from "@/features/people/profiles"
import { getSetting, getHouseholdTimezone } from "@/features/settings/actions"
import { getDatePartsInTZ } from "@/lib/date-utils"
import { getLatestExchangeRates } from "@/features/market/market-data"
import { SubscriptionForm } from "@/features/subscriptions/ui/subscription-form"
import { SubscriptionsList } from "@/features/subscriptions/ui/subscriptions-list"
import { SubscriptionProjectionChart } from "@/features/subscriptions/ui/subscription-timing"
import { Card } from "@/components/ui/display"
import { AlertCircle } from "lucide-react"
import { toMonthlyCost, buildSubscriptionProjection, arsToUsd } from "@/lib/schedule-utils"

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
        <div className="p-4 sm:p-6 lg:p-8">
          <Card className="border-destructive bg-card p-6">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-5 w-5 text-destructive" />
              <p className="text-foreground">Error al cargar las suscripciones</p>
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

  // Suscripciones no-mensuales con vencimiento en el mes actual, resuelto en la
  // zona del hogar y no en la del servidor. Ver TD-003.
  const now = new Date()
  const timezone = await getHouseholdTimezone()
  const today = getDatePartsInTZ(now, timezone)
  const currentYear = today.year
  const currentMonth = today.month - 1 // 0-indexed, como Date#getMonth()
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

  const monthlyCommitmentCost = monthlyOnlyCost + annualsDueThisMonthCost
  const trialCount = subscriptions.filter((s) => s.status === "en_prueba").length

  const { data: projectionData, unprojectedCount } = buildSubscriptionProjection(activeSubs, now, tarjetaRate, timezone)

  return (
    <div className="flex flex-1 flex-col">
      <Header title="Suscripciones" subtitle="Gestiona tus servicios y suscripciones">
        <SubscriptionForm categories={categories} isAdmin={isAdmin} />
      </Header>

      <div className="mx-auto w-full max-w-[1500px] flex-1 space-y-10 p-4 sm:p-6 lg:p-8">
        <section aria-labelledby="suscripciones-compromiso" className="space-y-5">
          <h2 id="suscripciones-compromiso" className="tri-section-heading">01 — Compromiso mensual</h2>
          <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Este mes</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                ${monthlyCommitmentCost.toFixed(2)}{" "}
                <span className="text-sm font-normal text-muted-foreground">USD/mes</span>
              </p>
              {annualsDueThisMonthCost > 0 && (
                <p className="text-xs text-muted-foreground">incl. anuales con venc. este mes</p>
              )}
            </div>
          </Card>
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
        </section>

        <section aria-labelledby="suscripciones-proyeccion" className="space-y-5">
          <h2 id="suscripciones-proyeccion" className="tri-section-heading">02 — Próximos vencimientos</h2>
          <SubscriptionProjectionChart
            data={projectionData}
            baseMonthlyCost={monthlyOnlyCost}
            unprojectedCount={unprojectedCount}
          />
        </section>

        <section aria-labelledby="suscripciones-servicios" className="space-y-5">
          <h2 id="suscripciones-servicios" className="tri-section-heading">03 — Servicios</h2>
          <SubscriptionsList
            subscriptions={subscriptions}
            categories={categories}
            isAdmin={isAdmin}
            alertDays={alertDays}
          />
        </section>
      </div>
    </div>
  )
}
