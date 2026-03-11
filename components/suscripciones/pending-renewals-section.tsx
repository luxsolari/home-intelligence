"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Loader2, RefreshCw, PowerOff } from "lucide-react"
import { renewSubscription, updateSubscriptionStatus } from "@/lib/actions/subscriptions"
import { PERIOD_LABELS } from "./subscription-form"
import { logClientError } from "@/lib/server-error-utils"
import { useRouter } from "next/navigation"
import { useToast } from "@/hooks/use-toast"
import type { Subscription } from "@/lib/types"

interface PendingRenewalsSectionProps {
  overdueSubscriptions: Subscription[]
}

export function PendingRenewalsSection({ overdueSubscriptions }: PendingRenewalsSectionProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [loadingId, setLoadingId] = useState<string | null>(null)

  if (overdueSubscriptions.length === 0) return null

  const handleRenew = async (id: string, name: string) => {
    setLoadingId(`renew-${id}`)
    try {
      const result = await renewSubscription(id)
      if (result.success) {
        toast({ title: `${name} renovada`, description: "La fecha de renovación fue actualizada" })
        router.refresh()
      } else {
        toast({ title: "Error al renovar", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error renewing subscription:", error)
    } finally {
      setLoadingId(null)
    }
  }

  const handleDeactivate = async (id: string, name: string) => {
    setLoadingId(`deactivate-${id}`)
    try {
      const result = await updateSubscriptionStatus(id, "inactivo")
      if (result.success) {
        toast({ title: `${name} desactivada`, description: "La suscripción fue marcada como inactiva" })
        router.refresh()
      } else {
        toast({ title: "Error al desactivar", description: result.error, variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error deactivating subscription:", error)
    } finally {
      setLoadingId(null)
    }
  }

  return (
    <div className="rounded-lg border border-amber-200 bg-amber-50/50 p-4 dark:border-amber-800 dark:bg-amber-950/20">
      <p className="mb-3 text-sm font-semibold text-amber-900 dark:text-amber-100">
        Renovaciones pendientes ({overdueSubscriptions.length})
      </p>
      <div className="space-y-2">
        {overdueSubscriptions.map((s) => {
          const isRenewing = loadingId === `renew-${s.id}`
          const isDeactivating = loadingId === `deactivate-${s.id}`
          const isLoading = isRenewing || isDeactivating
          const renewalValue = s.renewal_at || s.renewal_date

          // Calcular días vencidos desde el valor de renovación
          let daysOverdue = 0
          if (renewalValue) {
            const renewDate = new Date(renewalValue.includes("T") ? renewalValue : `${renewalValue}T00:00:00`)
            const now = new Date()
            daysOverdue = Math.floor((now.getTime() - renewDate.getTime()) / (1000 * 60 * 60 * 24))
          }

          return (
            <div
              key={s.id}
              className="flex flex-col gap-2 rounded-md border border-amber-200/60 bg-white p-3 dark:border-amber-800/40 dark:bg-amber-950/10 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <span className="privacy-sensitive text-sm font-medium">{s.service_name}</span>
                <Badge variant="outline" className="text-xs">
                  {PERIOD_LABELS[s.period] ?? s.period}
                </Badge>
                {daysOverdue > 0 && (
                  <span className="text-xs text-amber-700 dark:text-amber-400">
                    Vence hace {daysOverdue}d
                  </span>
                )}
              </div>
              <div className="flex shrink-0 gap-2" onClick={(e) => e.stopPropagation()}>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isLoading}
                  onClick={() => handleRenew(s.id, s.service_name)}
                  className="gap-1.5"
                >
                  {isRenewing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                  Renovar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isLoading}
                  onClick={() => handleDeactivate(s.id, s.service_name)}
                  className="gap-1.5 text-muted-foreground"
                >
                  {isDeactivating ? <Loader2 className="h-3 w-3 animate-spin" /> : <PowerOff className="h-3 w-3" />}
                  Desactivar
                </Button>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
