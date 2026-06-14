"use client"

import { useState, useEffect } from "react"
import { X, Bell } from "lucide-react"
import { Button } from "@/components/ui/button"
import { daysUntilDateOnly, daysUntilDateTime, normalizeDateOnly } from "@/lib/date-utils"
import type { Subscription } from "@/lib/types"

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
      className={`relative flex flex-col gap-2 md:flex-row md:items-center rounded-lg border p-4 ${
        hasOverdue
          ? "border-l-4 border-l-red-500 bg-red-50 dark:bg-red-950/20"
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
