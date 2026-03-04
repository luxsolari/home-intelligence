import { Header } from "@/components/layout/header"
import { getSubscriptions } from "@/lib/actions/subscriptions"
import { SubscriptionForm } from "@/components/suscripciones/subscription-form"
import { SubscriptionsList } from "@/components/suscripciones/subscriptions-list"
import { Card } from "@/components/ui/card"
import { AlertCircle } from "lucide-react"

export default async function SuscripcionesPage() {
  const result = await getSubscriptions()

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

  // Calculate totals
  const monthlyTotal = subscriptions
    .filter((s) => s.is_active && s.period === "monthly")
    .reduce((sum, s) => sum + (s.cost_usd || s.cost_ars / 1000), 0)

  const annualTotal = subscriptions
    .filter((s) => s.is_active && s.period === "annual")
    .reduce((sum, s) => sum + (s.cost_usd || s.cost_ars / 1000), 0)

  const trialCount = subscriptions.filter((s) => s.is_active && s.is_trial).length

  return (
    <div className="flex flex-col">
      <Header title="Suscripciones" subtitle="Gestiona tus servicios y suscripciones">
        <SubscriptionForm />
      </Header>

      <div className="space-y-6 p-6">
        {/* Summary Cards */}
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Gasto Mensual</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                ${monthlyTotal.toFixed(2)} <span className="text-sm font-normal text-muted-foreground">USD/mes</span>
              </p>
            </div>
          </Card>
          <Card className="p-4">
            <div className="space-y-1">
              <p className="text-sm text-muted-foreground">Gasto Anual</p>
              <p className="privacy-sensitive font-mono text-2xl font-bold">
                ${annualTotal.toFixed(2)} <span className="text-sm font-normal text-muted-foreground">USD/año</span>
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

        <SubscriptionsList subscriptions={subscriptions} />
      </div>
    </div>
  )
}
