"use client"

import { useState, useCallback, useTransition } from "react"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import {
  Bell,
  AlertTriangle,
  CreditCard,
  DollarSign,
  TrendingDown,
  FlaskConical,
  ShieldCheck,
  Inbox,
  X,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { AppNotification } from "@/lib/actions/notifications"
import { dismissRequestNotification } from "@/lib/actions/notifications"
import Link from "next/link"

interface NotificationsPopoverProps {
  initialNotifications: AppNotification[]
}

const iconMap = {
  veraz: ShieldCheck,
  subscription: CreditCard,
  exchange: DollarSign,
  balance: TrendingDown,
  trial: FlaskConical,
  inbox: Inbox,
}

const typeStyles = {
  urgent: "border-l-expense bg-expense/5",
  warning: "border-l-primary bg-primary/5",
  info: "border-l-border bg-muted/10",
}

const dotStyles = {
  urgent: "bg-expense",
  warning: "bg-primary",
  info: "bg-muted-foreground",
}

export function NotificationsPopover({ initialNotifications }: NotificationsPopoverProps) {
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState<Set<string>>(() => {
    if (typeof window === "undefined") return new Set()
    try {
      const stored = sessionStorage.getItem("home_intelligence_dismissed_notifs")
      return stored ? new Set(JSON.parse(stored)) : new Set()
    } catch {
      return new Set()
    }
  })
  const [notifications] = useState(initialNotifications)
  const [, startTransition] = useTransition()

  const visibleNotifications = notifications.filter((n) => !dismissed.has(n.id))
  const count = visibleNotifications.length

  const persistDismiss = useCallback((notification: AppNotification) => {
    if (!notification.persistentDismiss) return
    const { requestId, requestType } = notification.persistentDismiss
    startTransition(async () => {
      await dismissRequestNotification(requestId, requestType)
    })
  }, [])

  const handleDismiss = useCallback(
    (notification: AppNotification) => {
      const newDismissed = new Set(dismissed)
      newDismissed.add(notification.id)
      setDismissed(newDismissed)
      try {
        sessionStorage.setItem("home_intelligence_dismissed_notifs", JSON.stringify([...newDismissed]))
      } catch {
        // sessionStorage not available
      }
      persistDismiss(notification)
    },
    [dismissed, persistDismiss],
  )

  const handleDismissAll = useCallback(() => {
    const allIds = new Set(notifications.map((n) => n.id))
    setDismissed(allIds)
    try {
      sessionStorage.setItem("home_intelligence_dismissed_notifs", JSON.stringify([...allIds]))
    } catch {
      // sessionStorage not available
    }
    // Only fire server action for notifications that need persistent dismiss
    for (const n of notifications) {
      if (n.persistentDismiss) persistDismiss(n)
    }
  }, [notifications, persistDismiss])

  const handleLinkClick = useCallback(
    (notification: AppNotification) => {
      setOpen(false)
      // Also dismiss persistently on click-through
      const newDismissed = new Set(dismissed)
      newDismissed.add(notification.id)
      setDismissed(newDismissed)
      try {
        sessionStorage.setItem("home_intelligence_dismissed_notifs", JSON.stringify([...newDismissed]))
      } catch {}
      persistDismiss(notification)
    },
    [dismissed, persistDismiss],
  )

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative">
          <Bell className="h-4 w-4" />
          {count > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full bg-expense text-[10px] font-medium text-expense-foreground">
              {count > 9 ? "9+" : count}
            </span>
          )}
          <span className="sr-only">
            {count > 0 ? `${count} notificaciones` : "Sin notificaciones"}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0" sideOffset={8}>
        {/* Header */}
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h3 className="font-display text-sm font-semibold">Notificaciones</h3>
          {count > 0 && (
            <button
              type="button"
              onClick={handleDismissAll}
              className="text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              Descartar todas
            </button>
          )}
        </div>

        {/* Notifications list */}
        <div className="max-h-80 overflow-y-auto">
          {visibleNotifications.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
              <Bell className="h-8 w-8 text-muted-foreground/40" />
              <p className="text-sm text-muted-foreground">No hay notificaciones</p>
              <p className="text-xs text-muted-foreground/70">Todo en orden por ahora</p>
            </div>
          ) : (
            <>
              {/* Group label for request notifications */}
              {visibleNotifications.some((n) => n.persistentDismiss) && (
                <div className="border-b px-4 py-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                  Solicitudes
                </div>
              )}
            {visibleNotifications.map((notification) => {
              const Icon = iconMap[notification.icon] || AlertTriangle
              return (
                <div
                  key={notification.id}
                  className={cn(
                    "group relative border-b border-l-2 last:border-b-0",
                    typeStyles[notification.type],
                  )}
                >
                  <div className="flex items-start gap-3 px-4 py-3">
                    <div className="mt-0.5 flex-shrink-0">
                      <div className={cn("flex h-7 w-7 items-center justify-center rounded-full", dotStyles[notification.type] + "/15")}>
                        <Icon className={cn("h-3.5 w-3.5", {
                          "text-expense": notification.type === "urgent",
                          "text-primary": notification.type === "warning",
                          "text-muted-foreground": notification.type === "info",
                        })} />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      {notification.href ? (
                        <Link
                          href={notification.href}
                          onClick={() => handleLinkClick(notification)}
                          className="block hover:underline"
                        >
                          <p className="text-sm font-medium leading-tight">{notification.title}</p>
                        </Link>
                      ) : (
                        <p className="text-sm font-medium leading-tight">{notification.title}</p>
                      )}
                      <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">
                        {notification.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDismiss(notification)}
                      className="mt-0.5 flex-shrink-0 rounded p-0.5 text-muted-foreground/50 opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span className="sr-only">Descartar</span>
                    </button>
                  </div>
                </div>
              )
            })}
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
