"use client"

import { useState, useEffect, useCallback } from "react"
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
  X,
} from "lucide-react"
import { cn } from "@/lib/utils"
import type { AppNotification } from "@/lib/actions/notifications"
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
}

const typeStyles = {
  urgent: "border-l-expense bg-expense/5",
  warning: "border-l-amber-500 bg-amber-500/5",
  info: "border-l-blue-500 bg-blue-500/5",
}

const dotStyles = {
  urgent: "bg-expense",
  warning: "bg-amber-500",
  info: "bg-blue-500",
}

export function NotificationsPopover({ initialNotifications }: NotificationsPopoverProps) {
  const [open, setOpen] = useState(false)
  const [dismissed, setDismissed] = useState<Set<string>>(new Set())
  const [notifications] = useState(initialNotifications)

  // Load dismissed notifications from sessionStorage
  useEffect(() => {
    try {
      const stored = sessionStorage.getItem("gasfin_dismissed_notifs")
      if (stored) {
        setDismissed(new Set(JSON.parse(stored)))
      }
    } catch {
      // sessionStorage not available
    }
  }, [])

  const visibleNotifications = notifications.filter((n) => !dismissed.has(n.id))
  const count = visibleNotifications.length

  const handleDismiss = useCallback(
    (id: string) => {
      const newDismissed = new Set(dismissed)
      newDismissed.add(id)
      setDismissed(newDismissed)
      try {
        sessionStorage.setItem("gasfin_dismissed_notifs", JSON.stringify([...newDismissed]))
      } catch {
        // sessionStorage not available
      }
    },
    [dismissed],
  )

  const handleDismissAll = useCallback(() => {
    const allIds = new Set(notifications.map((n) => n.id))
    setDismissed(allIds)
    try {
      sessionStorage.setItem("gasfin_dismissed_notifs", JSON.stringify([...allIds]))
    } catch {
      // sessionStorage not available
    }
  }, [notifications])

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
          <h3 className="font-serif text-sm font-semibold">Notificaciones</h3>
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
            visibleNotifications.map((notification) => {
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
                          "text-amber-600": notification.type === "warning",
                          "text-blue-600": notification.type === "info",
                        })} />
                      </div>
                    </div>
                    <div className="min-w-0 flex-1">
                      {notification.href ? (
                        <Link
                          href={notification.href}
                          onClick={() => setOpen(false)}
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
                      onClick={() => handleDismiss(notification.id)}
                      className="mt-0.5 flex-shrink-0 rounded p-0.5 text-muted-foreground/50 opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
                    >
                      <X className="h-3.5 w-3.5" />
                      <span className="sr-only">Descartar</span>
                    </button>
                  </div>
                </div>
              )
            })
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}
