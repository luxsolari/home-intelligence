"use client"

import { CalendarDays } from "lucide-react"
import { NotificationsPopover } from "@/components/layout/notifications-popover"
import useSWR from "swr"
import type { AppNotification } from "@/lib/actions/notifications"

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
  const today = new Date()
  const formattedDate = today.toLocaleDateString("es-AR", {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  })
  const weekNumber = getWeekNumber(today)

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
    <header className="flex min-h-16 items-center justify-between border-b border-border bg-card px-6 py-3">
      <div>
        <h1 className="font-serif text-xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-4">
        {children}
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <CalendarDays className="h-4 w-4" />
          <span className="capitalize">{formattedDate}</span>
          <span className="rounded bg-muted px-1.5 py-0.5 text-xs font-medium">Semana {weekNumber}</span>
        </div>
        <NotificationsPopover initialNotifications={notifications} />
      </div>
    </header>
  )
}
