"use client"

import { useEffect, useState } from "react"
import { usePathname } from "next/navigation"
import { CalendarDays, ShieldAlert } from "lucide-react"
import { NotificationsPopover } from "@/components/layout/notifications-popover"
import { DashboardPrivacyToggle } from "@/components/dashboard/privacy-toggle"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { Badge } from "@/components/ui/badge"
import useSWR from "swr"
import type { AppNotification } from "@/lib/actions/notifications"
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
