"use client"

import { useEffect, useState } from "react"
import { CalendarDays, ShieldAlert } from "lucide-react"
import { NotificationsPopover } from "@/components/layout/notifications-popover"
import { DashboardPrivacyToggle } from "@/components/dashboard/privacy-toggle"
import { ThemeToggle } from "@/components/layout/theme-toggle"
import { Badge } from "@/components/ui/badge"
import useSWR from "swr"
import type { AppNotification } from "@/lib/actions/notifications"
import { formatDateCompactAR, getMetricBadgeStyle, cn } from "@/lib/utils"

const fetcher = (url: string) => fetch(url).then((r) => r.json())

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
    <header className="flex h-16 shrink-0 items-center justify-between border-b border-border bg-card px-6">
      <div>
        <div className="flex items-center gap-2">
          <h1 className="font-display text-xl font-bold tracking-tight">{title}</h1>
          {privacyEnabled && (
            <Badge className={cn("gap-1 text-[10px] uppercase tracking-wide", getMetricBadgeStyle())}>
              <ShieldAlert className="h-3 w-3" />
              Modo privado
            </Badge>
          )}
        </div>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-4">
        <DashboardPrivacyToggle />
        <ThemeToggle />
        {children}
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <CalendarDays className="h-4 w-4" />
          <span>{formattedDate}</span>
          <Badge className={cn("text-[10px] font-medium", getMetricBadgeStyle())}>Semana {weekNumber}</Badge>
        </div>
        <NotificationsPopover initialNotifications={notifications} />
      </div>
    </header>
  )
}
