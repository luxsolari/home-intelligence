"use client"

import type { CSSProperties } from "react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Badge } from "@/components/ui/badge"
import { cn, getUserBadgeStyle, getSubscriptionStatusStyle } from "@/lib/utils"
import { formatDateTimeInTZ, normalizeDateOnly, daysUntilDateOnly, daysUntilDateTime } from "@/lib/date-utils"
import { useTimeFormat } from "@/components/providers/time-format-context"
import { useTimezone } from "@/components/providers/timezone-context"
import type { Subscription } from "@/lib/types"
import { PERIOD_LABELS, STATUS_LABELS } from "./subscription-form"
import { toMonthlyCost } from "@/lib/subscription-utils"

interface SubscriptionDetailsModalProps {
  subscription: Subscription | null
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function SubscriptionDetailsModal({ subscription, open, onOpenChange }: SubscriptionDetailsModalProps) {
  const timezone = useTimezone()
  const timeFormat = useTimeFormat()
  if (!subscription) return null

  const formatCurrency = (usd: number, ars: number) => {
    const parts: string[] = []
    if (usd > 0) parts.push(`$${usd.toFixed(2)} USD`)
    if (ars > 0) parts.push(`$${ars.toFixed(2)} ARS`)
    return parts.length > 0 ? parts.join(" / ") : "-"
  }

  const renewalValue = subscription.renewal_at || subscription.renewal_date
  const trialValue = subscription.trial_end_at || subscription.trial_end_date

  const getDaysUntil = (value: string | null | undefined) => {
    if (!value) return null
    if (value.includes("T")) return daysUntilDateTime(value)
    return daysUntilDateOnly(normalizeDateOnly(value))
  }

  const daysUntilRenewal = getDaysUntil(renewalValue)
  const daysUntilTrial = getDaysUntil(trialValue)
  const isRenewalSoon = daysUntilRenewal !== null && daysUntilRenewal <= 7
  const isTrialEnding = daysUntilTrial !== null && daysUntilTrial <= 3

  const periodLabel = PERIOD_LABELS[subscription.period] ?? subscription.period
  const showMonthly = subscription.period !== "monthly" && subscription.period !== "free"
  const monthlyCostUsd = subscription.cost_usd > 0 ? toMonthlyCost(subscription.cost_usd, subscription.period) : null
  const monthlyCostArs = subscription.cost_ars > 0 ? toMonthlyCost(subscription.cost_ars, subscription.period) : null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="app-privacy-scope max-w-lg" overlayClassName="bg-black/45 backdrop-blur-sm">
        <DialogHeader>
          <DialogTitle className="privacy-sensitive font-serif text-lg">{subscription.service_name}</DialogTitle>
        </DialogHeader>

        <div className="space-y-5">
          {/* Status + Category */}
          <div className="flex flex-wrap gap-2">
            <Badge className={cn("text-xs", getSubscriptionStatusStyle(subscription.status))}>
              {STATUS_LABELS[subscription.status] ?? subscription.status}
            </Badge>
            {subscription.status === "en_prueba" && daysUntilTrial !== null && (
              <Badge
                variant="outline"
                className={cn(
                  "text-xs",
                  isTrialEnding
                    ? "border-red-400 bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-300"
                    : "border-blue-400 bg-blue-100 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300",
                )}
              >
                Prueba · {daysUntilTrial}d
              </Badge>
            )}
            {subscription.is_shared && (
              <Badge variant="outline" className="border-violet-400 bg-violet-100 text-violet-800 dark:bg-violet-900/30 dark:text-violet-300">
                Compartida
              </Badge>
            )}
            {subscription.category && (
              <Badge variant="outline" className="privacy-sensitive">
                {subscription.category}
              </Badge>
            )}
          </div>

          {/* Cost */}
          <div className="border-t pt-4">
            <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Costo</p>
            <div className="flex items-baseline justify-between">
              <span className="privacy-sensitive font-mono text-xl font-bold">
                {formatCurrency(subscription.cost_usd, subscription.cost_ars)}
              </span>
              <span className="text-sm text-muted-foreground">{periodLabel}</span>
            </div>
            {showMonthly && (
              <div className="mt-1 text-xs text-muted-foreground font-mono privacy-sensitive">
                {monthlyCostUsd !== null && monthlyCostUsd > 0 && (
                  <span>~${monthlyCostUsd.toFixed(2)}/mo USD</span>
                )}
                {monthlyCostArs !== null && monthlyCostArs > 0 && (
                  <span className="ml-2">~${monthlyCostArs.toFixed(2)}/mo ARS</span>
                )}
              </div>
            )}
          </div>

          {/* Details grid */}
          <div className="border-t pt-4">
            <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">Detalles</p>
            <div className="space-y-2 text-sm">
              {subscription.payment_method && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Método de pago</span>
                  <span className="privacy-sensitive font-mono">{subscription.payment_method}</span>
                </div>
              )}
              {renewalValue && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Renovación</span>
                  <span className={cn("privacy-sensitive", isRenewalSoon && "font-semibold text-amber-500")}>
                    {formatDateTimeInTZ(renewalValue, timezone, { timeFormat })}
                    {daysUntilRenewal !== null && (
                      <span className="ml-1 text-xs text-muted-foreground">({daysUntilRenewal}d)</span>
                    )}
                  </span>
                </div>
              )}
              {subscription.status === "en_prueba" && trialValue && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Fin de prueba</span>
                  <span className={cn("privacy-sensitive", isTrialEnding && "font-semibold text-red-500")}>
                    {formatDateTimeInTZ(trialValue, timezone, { timeFormat })}
                    {daysUntilTrial !== null && (
                      <span className="ml-1 text-xs text-muted-foreground">({daysUntilTrial}d)</span>
                    )}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Description */}
          {subscription.description && (
            <div className="border-t pt-4">
              <p className="mb-2 text-xs uppercase tracking-wide text-muted-foreground">Descripción</p>
              <p className="privacy-sensitive text-sm text-muted-foreground">{subscription.description}</p>
            </div>
          )}

          {/* System metadata */}
          <div className="border-t pt-4">
            <p className="mb-3 text-xs uppercase tracking-wide text-muted-foreground">Información del Sistema</p>
            <div className="space-y-2 text-xs text-muted-foreground">
              <div className="flex items-center justify-between">
                <span>Creado:</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">{formatDateTimeInTZ(subscription.created_at, timezone, { timeFormat })}</span>
                  {subscription.creator && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(subscription.creator.avatar_color) as CSSProperties}
                    >
                      {subscription.creator.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="flex items-center justify-between">
                <span>Última modificación:</span>
                <div className="flex items-center gap-2">
                  <span className="privacy-sensitive font-mono">{formatDateTimeInTZ(subscription.updated_at, timezone, { timeFormat })}</span>
                  {subscription.updater && (
                    <Badge
                      variant="outline"
                      className="privacy-sensitive h-5 text-[10px] font-medium bg-[var(--user-badge-bg-light)] border-[var(--user-badge-border-light)] text-[var(--user-badge-text-light)] dark:bg-[var(--user-badge-bg-dark)] dark:border-[var(--user-badge-border-dark)] dark:text-[var(--user-badge-text-dark)]"
                      style={getUserBadgeStyle(subscription.updater.avatar_color) as CSSProperties}
                    >
                      {subscription.updater.full_name}
                    </Badge>
                  )}
                </div>
              </div>
              <div className="privacy-sensitive flex justify-between font-mono text-[10px] break-all">
                <span className="mr-2">ID:</span>
                <span>{subscription.id}</span>
              </div>
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
