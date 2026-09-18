import type React from "react"
import { Sidebar } from "@/components/layout/sidebar"
import { MobileNavigation } from "@/components/layout/mobile-navigation"
import { AutoRefresh } from "@/components/layout/auto-refresh"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { getSetting } from "@/lib/actions/settings"
import { getDataScope } from "@/lib/actions/data-scope"
import { getShowOrphanedRecords } from "@/lib/actions/orphaned-scope"
import { TimezoneProvider } from "@/components/providers/timezone-context"
import { TimeFormatProvider } from "@/components/providers/time-format-context"
import { redirect } from "next/navigation"
import { getAppEnvironment } from "@/lib/env"
import { DEFAULT_TIMEZONE, DEFAULT_TIME_FORMAT } from "@/lib/date-utils"

const DEFAULT_REFRESH_INTERVAL = 30_000

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [profile, userTimezone, userTimeFormat, scope, refreshIntervalRaw, showOrphaned] = await Promise.all([
    getCurrentProfile(),
    getSetting("user_timezone"),
    getSetting("time_format"),
    getDataScope(),
    getSetting("auto_refresh_interval"),
    getShowOrphanedRecords(),
  ])

  if (!profile) {
    redirect("/auth/login")
  }

  const refreshInterval = refreshIntervalRaw !== null
    ? Number.parseInt(refreshIntervalRaw, 10)
    : DEFAULT_REFRESH_INTERVAL

  const env = getAppEnvironment()

  return (
    <TimeFormatProvider timeFormat={userTimeFormat || DEFAULT_TIME_FORMAT}>
      <TimezoneProvider timezone={userTimezone || DEFAULT_TIMEZONE}>
        <div className="flex h-screen overflow-hidden">
          <Sidebar profile={profile} scope={scope} env={env} showOrphaned={showOrphaned} />
          <div className="flex min-w-0 flex-1 flex-col">
            <MobileNavigation profile={profile} scope={scope} env={env} showOrphaned={showOrphaned} />
            <main className="app-privacy-scope min-w-0 flex-1 overflow-y-auto">
              {children}
            </main>
          </div>
          <AutoRefresh interval={Number.isFinite(refreshInterval) ? refreshInterval : DEFAULT_REFRESH_INTERVAL} />
        </div>
      </TimezoneProvider>
    </TimeFormatProvider>
  )
}
