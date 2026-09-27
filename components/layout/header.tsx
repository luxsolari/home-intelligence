"use client"

import { useCallback, useEffect, useState, useTransition } from "react"
import Link from "next/link"
import { usePathname } from "next/navigation"
import {
  CalendarDays, ShieldAlert, Bell, AlertTriangle, CreditCard, DollarSign,
  TrendingDown, FlaskConical, ShieldCheck, Inbox, X, Eye, EyeOff,
} from "lucide-react"
import useSWR from "swr"
import { ThemeToggle } from "@/components/providers/preferences"
import { Badge } from "@/components/ui/display"
import { Button } from "@/components/ui/button"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { dismissRequestNotification, type AppNotification } from "@/features/dashboard/attention"
import { formatDateCompactAR, getMetricBadgeStyle, cn } from "@/lib/utils"

const fetcher = (url: string) => fetch(url).then((r) => r.json())

// La volanta nombra el dominio del que trata la página; el título nombra lo que
// la página muestra. Repetir el título en la volanta desperdicia la línea, así
// que ninguna etiqueta de acá debería coincidir con el `title` de su ruta ni con
// el encabezado de su primera sección, que suele llevar el mismo índice.
const ROUTE_LABELS = [
  { prefix: "/admin", index: "A", label: "Control" },
  { prefix: "/transacciones", index: "02", label: "Movimientos" },
  { prefix: "/proyecciones", index: "03", label: "Planificación" },
  { prefix: "/balance", index: "04", label: "Resultados" },
  { prefix: "/balances", index: "04", label: "Resultados" },
  { prefix: "/suscripciones", index: "05", label: "Servicios" },
  { prefix: "/cotizaciones", index: "06", label: "Mercado" },
  { prefix: "/cuentas", index: "07", label: "Liquidez" },
  { prefix: "/activos", index: "08", label: "Inversiones" },
  { prefix: "/solicitudes", index: "09", label: "Aprobaciones" },
  { prefix: "/configuracion", index: "10", label: "Preferencias" },
  { prefix: "/perfil", index: "11", label: "Personal" },
] as const

function getRouteLabel(pathname: string) {
  if (pathname === "/") return { index: "01", label: "Panorama" }
  return ROUTE_LABELS.find(({ prefix }) => pathname.startsWith(prefix)) ?? { index: "—", label: "Home Intelligence" }
}

interface HeaderProps {
  title: string
  subtitle?: string
  children?: React.ReactNode
}

function getWeekNumber(date: Date): number {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()))
  const dayNum = d.getUTCDay() || 7
  d.setUTCDate(d.getUTCDate() + 4 - dayNum)
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1))
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7)
}

export function Header({ title, subtitle, children }: HeaderProps) {
  const pathname = usePathname()
  const routeLabel = getRouteLabel(pathname)
  const [privacyEnabled, setPrivacyEnabled] = useState(false)
  const today = new Date()
  const formattedDate = formatDateCompactAR(today)
  const weekNumber = getWeekNumber(today)

  useEffect(() => {
    const updateFromAttribute = () => {
      setPrivacyEnabled(document.documentElement.getAttribute("data-privacy-mode") === "on")
    }

    updateFromAttribute()

    const observer = new MutationObserver(updateFromAttribute)
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-privacy-mode"],
    })

    return () => observer.disconnect()
  }, [])

  const { data } = useSWR<{ success: boolean; data: AppNotification[] }>(
    "/api/notifications",
    fetcher,
    {
      revalidateOnFocus: false,
      dedupingInterval: 60000,
    },
  )

  const notifications = data?.success ? data.data : []

  return (
    <header className="shrink-0 border-b border-foreground bg-card px-4 py-4 dark:border-border/70 sm:px-6 lg:min-h-28 lg:px-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="tri-label mb-1">{routeLabel.index} — {routeLabel.label}</p>
          <div className="flex items-center gap-2">
            <h1 className="truncate font-display text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
            {privacyEnabled && (
              <Badge className={cn("gap-1 text-[10px] uppercase tracking-wide", getMetricBadgeStyle())}>
                <ShieldAlert className="h-3 w-3" />
                Modo privado
              </Badge>
            )}
          </div>
          {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2 sm:gap-3">
          <DashboardPrivacyToggle />
          <div className="hidden lg:block xl:hidden">
            <ThemeToggle compact />
          </div>
          <div className="hidden xl:block">
            <ThemeToggle />
          </div>
          <div className="hidden items-center gap-3 text-sm text-muted-foreground xl:flex">
            <CalendarDays className="h-4 w-4" />
            <span>{formattedDate}</span>
            <Badge className={cn("text-[10px] font-medium", getMetricBadgeStyle())}>Semana {weekNumber}</Badge>
          </div>
          <NotificationsPopover initialNotifications={notifications} />
        </div>
      </div>
      {children && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3 dark:border-border/55">
          {children}
        </div>
      )}
    </header>
  )
}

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

function NotificationsPopover({ initialNotifications }: NotificationsPopoverProps) {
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
                      className="mt-0.5 flex-shrink-0 p-0.5 text-muted-foreground/50 opacity-0 transition-opacity hover:text-foreground group-hover:opacity-100"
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

const STORAGE_KEY = "app_privacy_mode"

function DashboardPrivacyToggle() {
  const [enabled, setEnabled] = useState(() => {
    if (typeof window === "undefined") return false
    return localStorage.getItem(STORAGE_KEY) === "on"
  })

  useEffect(() => {
    document.documentElement.setAttribute("data-privacy-mode", enabled ? "on" : "off")
    localStorage.setItem(STORAGE_KEY, enabled ? "on" : "off")

    return () => {
      document.documentElement.removeAttribute("data-privacy-mode")
    }
  }, [enabled])

  return (
    <Button
      type="button"
      variant={enabled ? "secondary" : "outline"}
      size="sm"
      aria-pressed={enabled}
      onClick={() => setEnabled((current) => !current)}
      className="gap-2"
    >
      {enabled ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      <span className="hidden xl:inline">Privacidad</span>
    </Button>
  )
}
