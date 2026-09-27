"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import { X, Bell, Loader2, RefreshCw, PowerOff } from "lucide-react"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { renewSubscription, updateSubscriptionStatus } from "@/lib/actions/subscriptions"
import { daysUntilDateOnly, daysUntilDateTime, normalizeDateOnly } from "@/lib/date-utils"
import { logClientError } from "@/lib/server-error-utils"
import { toast } from "@/lib/toast"
import type { Subscription } from "@/lib/types"
import { PERIOD_LABELS } from "./subscription-form"

const SESSION_KEY = "renewal_banner_dismissed"

interface RenewalAlertBannerProps {
  subscriptions: Subscription[]
  alertDays: number
}

interface AlertEntry {
  id: string
  name: string
  days: number
  isOverdue: boolean
}

export function RenewalAlertBanner({ subscriptions, alertDays }: RenewalAlertBannerProps) {
  // null = not yet mounted (SSR guard); false/true = actual dismissed state
  const [dismissed, setDismissed] = useState<boolean | null>(null)

  useEffect(() => {
    // Initializing from sessionStorage (external store) — legitimate setState in effect
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setDismissed(
      typeof sessionStorage !== "undefined"
        ? sessionStorage.getItem(SESSION_KEY) === "1"
        : false,
    )
  }, [])

  const handleDismiss = () => {
    sessionStorage.setItem(SESSION_KEY, "1")
    setDismissed(true)
  }

  if (dismissed === null || dismissed) return null

  // Solo considera suscripciones activas o en prueba
  const alertable = subscriptions.filter(
    (s) => s.status === "activo" || s.status === "en_prueba",
  )

  const entries: AlertEntry[] = []

  for (const s of alertable) {
    const renewalValue = s.renewal_at || s.renewal_date
    if (!renewalValue) continue

    const days = renewalValue.includes("T")
      ? daysUntilDateTime(renewalValue)
      : daysUntilDateOnly(normalizeDateOnly(renewalValue))

    if (days === null) continue

    if (days <= 0 || days <= alertDays) {
      entries.push({
        id: s.id,
        name: s.service_name,
        days,
        isOverdue: days <= 0,
      })
    }
  }

  if (entries.length === 0) return null

  const hasOverdue = entries.some((e) => e.isOverdue)

  return (
    <div
      className={`relative flex flex-col gap-2 border p-4 md:flex-row md:items-center ${
        hasOverdue
          ? "border-l-4 border-l-destructive bg-destructive/10"
          : "border-l-4 border-l-primary/60 bg-primary/5"
      }`}
    >
      <Bell className={`mt-0.5 h-4 w-4 shrink-0 ${hasOverdue ? "text-expense" : "text-primary"}`} />
      <div className="flex-1 space-y-1 min-w-0">
        <p className={`break-words text-sm font-medium ${hasOverdue ? "text-foreground" : "text-foreground"}`}>
          {hasOverdue ? "Renovaciones vencidas" : "Renovaciones próximas"}
        </p>
        <ul className="space-y-0.5">
          {entries.map((e) => (
            <li key={e.id} className="text-xs text-muted-foreground break-words">
              <span className="font-medium privacy-sensitive">{e.name}</span>
              {e.isOverdue
                ? ` — vencida hace ${Math.abs(e.days)} ${Math.abs(e.days) === 1 ? "día" : "días"}`
                : ` — vence en ${e.days} ${e.days === 1 ? "día" : "días"}`}
            </li>
          ))}
        </ul>
      </div>
      <Button
        variant="ghost"
        size="icon"
        className="h-6 w-6 shrink-0 opacity-60 hover:opacity-100"
        onClick={handleDismiss}
        aria-label="Cerrar alerta"
      >
        <X className="h-3 w-3" />
      </Button>
    </div>
  )
}

interface PendingRenewalsSectionProps {
  overdueSubscriptions: Subscription[]
}

export function PendingRenewalsSection({ overdueSubscriptions }: PendingRenewalsSectionProps) {
  const router = useRouter()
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
    <div className="border border-primary/30 bg-primary/5 p-4">
      <p className="mb-3 text-sm font-semibold text-foreground">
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
              className="flex flex-col gap-2 border border-border bg-card p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex flex-1 flex-wrap items-center gap-2">
                <span className="privacy-sensitive text-sm font-medium">{s.service_name}</span>
                <Badge variant="outline" className="text-xs">
                  {PERIOD_LABELS[s.period] ?? s.period}
                </Badge>
                {daysOverdue > 0 && (
                  <span className="text-xs text-primary">
                    Vence hace {daysOverdue}d
                  </span>
                )}
              </div>
              <div className="flex shrink-0 gap-2" onClick={(e) => e.stopPropagation()}>
                <Button pending={isLoading}
                  size="sm"
                  variant="outline"
                  disabled={isLoading}
                  onClick={() => handleRenew(s.id, s.service_name)}
                  className="gap-1.5"
                >
                  {isRenewing ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
                  Renovar
                </Button>
                <Button pending={isLoading}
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
