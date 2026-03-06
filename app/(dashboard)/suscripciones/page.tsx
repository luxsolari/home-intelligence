import { Header } from "@/components/layout/header"
import { getSubscriptions, getSubscriptionCategories } from "@/lib/actions/subscriptions"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { SubscriptionForm, PERIOD_LABELS } from "@/components/suscripciones/subscription-form"
import { SubscriptionsList } from "@/components/suscripciones/subscriptions-list"
import { Card } from "@/components/ui/card"
import { AlertCircle } from "lucide-react"

// Normalize any period to its monthly cost equivalent for summary cards
const PERIOD_TO_MONTHLY_MULTIPLIER: Record<string, number> = {
  weekly:   52 / 12,  // ~4.33
  monthly:  1,
  quarterly: 1 / 3,
  biannual: 1 / 6,
  annual:   1 / 12,
}
function toMonthlyCost(cost: number, period: string): number {
  return cost * (PERIOD_TO_MONTHLY_MULTIPLIER[period] ?? 1)
}

export default async function SuscripcionesPage() {
  const [result, categoriesResult, profile] = await Promise.all([
    getSubscriptions(),
    getSubscriptionCategories(),
    getCurrentProfile(),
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

  // Estimated monthly cost across all active subscriptions (normalized)
  const estimatedMonthlyCost = subscriptions
    .filter((s) => s.is_active)
    .reduce((sum, s) => sum + toMonthlyCost(s.cost_usd || s.cost_ars / 1000, s.period), 0)

  // Estimated annual cost
  const estimatedAnnualCost = estimatedMonthlyCost * 12

  const trialCount = subscriptions.filter((s) => s.is_active && s.is_trial).length

  return (
    <div className="flex flex-1 flex-col">
      <Header title="Suscripciones" subtitle="Gestiona tus servicios y suscripciones">
        <SubscriptionForm categories={categories} isAdmin={isAdmin} />
      </Header>

      <div className="flex-1 space-y-6 p-6">
        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Costo Mensual Est.</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                ${estimatedMonthlyCost.toFixed(2)} <span className="text-sm font-normal text-muted-foreground">USD/mes</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Costo Anual Est.</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                ${estimatedAnnualCost.toFixed(2)} <span className="text-sm font-normal text-muted-foreground">USD/año</span>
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

        <SubscriptionsList subscriptions={subscriptions} categories={categories} isAdmin={isAdmin} />
      </div>
    </div>
  )
}
