"use client"

import { Card } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import type { Subscription } from "@/lib/types"
import { SubscriptionForm } from "./subscription-form"
import { deleteSubscription, toggleSubscriptionActive } from "@/lib/actions/subscriptions"
import { logClientError } from "@/lib/server-error-utils"
import { Edit, Trash2, AlertCircle } from "lucide-react"
import { useRouter } from "next/navigation"
import { useState } from "react"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog"
import { Switch } from "@/components/ui/switch"
import { getCategoryBadgeStyle, getAlertBadgeStyle, cn } from "@/lib/utils"
import { daysUntilDateOnly, daysUntilDateTime, formatDateOnlyCompactAR, normalizeDateOnly } from "@/lib/date-utils"

interface SubscriptionsListProps {
  subscriptions: Subscription[]
}

export function SubscriptionsList({ subscriptions }: SubscriptionsListProps) {
  const router = useRouter()
  const [deletingId, setDeletingId] = useState<string | null>(null)

  const handleDelete = async (id: string) => {
    setDeletingId(id)
    try {
      await deleteSubscription(id)
      router.refresh()
    } catch (error) {
      logClientError("Error deleting subscription:", error)
    } finally {
      setDeletingId(null)
    }
  }

  const handleToggleActive = async (id: string, isActive: boolean) => {
    try {
      await toggleSubscriptionActive(id, !isActive)
      router.refresh()
    } catch (error) {
      logClientError("Error toggling subscription:", error)
    }
  }

  const formatCurrency = (valueUsd: number, valueArs: number) => {
    if (valueUsd > 0 && valueArs > 0) {
      return `$${valueUsd.toFixed(2)} USD / $${valueArs.toFixed(2)} ARS`
    }
    if (valueUsd > 0) {
      return `$${valueUsd.toFixed(2)} USD`
    }
    if (valueArs > 0) {
      return `$${valueArs.toFixed(2)} ARS`
    }
    return "-"
  }

  const subscriptionDateTime = (value: string | null) => (value && value.includes("T") ? value : null)

  const getDaysUntilRenewal = (renewalDate: string | null) => {
    const renewalAt = subscriptionDateTime(renewalDate)
    if (renewalAt) return daysUntilDateTime(renewalAt)
    if (!renewalDate) return null
    return daysUntilDateOnly(normalizeDateOnly(renewalDate))
  }

  const getTrialDaysRemaining = (trialEndDate: string | null) => {
    const trialAt = subscriptionDateTime(trialEndDate)
    if (trialAt) return daysUntilDateTime(trialAt)
    if (!trialEndDate) return null
    return daysUntilDateOnly(normalizeDateOnly(trialEndDate))
  }

  const activeSubscriptions = subscriptions.filter((s) => s.is_active)
  const inactiveSubscriptions = subscriptions.filter((s) => !s.is_active)

  return (
    <div className="space-y-6">
      {/* Active Subscriptions */}
      <div>
        <h3 className="mb-4 font-serif text-lg font-semibold">Suscripciones Activas ({activeSubscriptions.length})</h3>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {activeSubscriptions.map((subscription) => {
            const renewalValue = subscription.renewal_at || subscription.renewal_date
            const trialValue = subscription.trial_end_at || subscription.trial_end_date
            const daysUntilRenewal = getDaysUntilRenewal(renewalValue)
            const trialDaysRemaining = getTrialDaysRemaining(trialValue)
            const isRenewalSoon = daysUntilRenewal !== null && daysUntilRenewal <= 7
            const isTrialEnding = trialDaysRemaining !== null && trialDaysRemaining <= 3

            return (
              <Card key={subscription.id} className="p-4">
                <div className="space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h4 className="privacy-sensitive font-semibold">{subscription.service_name}</h4>
                      {subscription.category && (
                        <Badge variant="outline" className="mt-1 text-xs">
                          {subscription.category}
                        </Badge>
                      )}
                    </div>
                    <Switch
                      checked={subscription.is_active}
                      onCheckedChange={() => handleToggleActive(subscription.id, subscription.is_active)}
                    />
                  </div>

                  {subscription.is_trial && (
                    <Badge
                      className={cn(
                        "flex items-center gap-2 text-xs",
                        isTrialEnding ? getAlertBadgeStyle("danger") : getAlertBadgeStyle("info")
                      )}
                    >
                      <AlertCircle className="h-3 w-3" />
                      <span>
                        Prueba
                        {trialDaysRemaining !== null &&
                          ` (${trialDaysRemaining} ${trialDaysRemaining === 1 ? "día" : "días"})`}
                      </span>
                    </Badge>
                  )}

                  <div className="space-y-1 text-sm">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Costo:</span>
                      <span className="privacy-sensitive font-mono font-medium">
                        {formatCurrency(subscription.cost_usd, subscription.cost_ars)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Período:</span>
                      <span className="capitalize">{subscription.period === "monthly" ? "Mensual" : "Anual"}</span>
                    </div>
                    {subscription.payment_method && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Pago:</span>
                        <span className="privacy-sensitive font-mono text-xs">{subscription.payment_method}</span>
                      </div>
                    )}
                    {renewalValue && (
                      <div className="flex justify-between">
                        <span className="text-muted-foreground">Renueva:</span>
                        <span className={isRenewalSoon ? "font-medium text-amber-600" : ""}>
                          {formatDateOnlyCompactAR(normalizeDateOnly(renewalValue))}
                          {daysUntilRenewal !== null && ` (${daysUntilRenewal}d)`}
                        </span>
                      </div>
                    )}
                  </div>

                  {subscription.description && (
                    <p className="privacy-sensitive text-xs text-muted-foreground">{subscription.description}</p>
                  )}

                  <div className="flex gap-2 pt-2">
                    <SubscriptionForm
                      subscription={subscription}
                      trigger={
                        <Button variant="outline" size="sm" className="flex-1 bg-transparent">
                          <Edit className="mr-2 h-3 w-3" />
                          Editar
                        </Button>
                      }
                    />
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="outline" size="sm" disabled={deletingId === subscription.id}>
                          <Trash2 className="h-3 w-3 text-destructive" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>¿Eliminar suscripción?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Esta acción no se puede deshacer. Se eliminará permanentemente la suscripción a{" "}
                            <strong>{subscription.service_name}</strong>.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(subscription.id)}>Eliminar</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </Card>
            )
          })}
        </div>
      </div>

      {/* Inactive Subscriptions */}
      {inactiveSubscriptions.length > 0 && (
        <div>
          <h3 className="mb-4 font-serif text-lg font-semibold text-muted-foreground">
            Suscripciones Inactivas ({inactiveSubscriptions.length})
          </h3>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {inactiveSubscriptions.map((subscription) => (
              <Card key={subscription.id} className="p-4 opacity-60">
                <div className="space-y-3">
                  <div className="flex items-start justify-between">
                    <div className="flex-1">
                      <h4 className="privacy-sensitive font-semibold">{subscription.service_name}</h4>
                      {subscription.category && (
                        <Badge className={cn("mt-1 text-xs", getCategoryBadgeStyle())}>
                          {subscription.category}
                        </Badge>
                      )}
                    </div>
                    <Switch
                      checked={subscription.is_active}
                      onCheckedChange={() => handleToggleActive(subscription.id, subscription.is_active)}
                    />
                  </div>

                  <div className="flex gap-2">
                    <SubscriptionForm
                      subscription={subscription}
                      trigger={
                        <Button variant="outline" size="sm" className="flex-1 bg-transparent">
                          <Edit className="mr-2 h-3 w-3" />
                          Editar
                        </Button>
                      }
                    />
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="outline" size="sm" disabled={deletingId === subscription.id}>
                          <Trash2 className="h-3 w-3 text-destructive" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>¿Eliminar suscripción?</AlertDialogTitle>
                          <AlertDialogDescription>
                            Esta acción no se puede deshacer. Se eliminará permanentemente la suscripción a{" "}
                            <strong>{subscription.service_name}</strong>.
                          </AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancelar</AlertDialogCancel>
                          <AlertDialogAction onClick={() => handleDelete(subscription.id)}>Eliminar</AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        </div>
      )}

      {subscriptions.length === 0 && (
        <Card className="p-12">
          <div className="text-center text-muted-foreground">
            <p>No hay suscripciones registradas</p>
            <p className="text-sm">Comienza agregando tu primera suscripción</p>
          </div>
        </Card>
      )}
    </div>
  )
}
