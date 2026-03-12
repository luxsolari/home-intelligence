import type React from "react"
import { Sidebar } from "@/components/layout/sidebar"
import { AutoRefresh } from "@/components/layout/auto-refresh"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { getSetting } from "@/lib/actions/settings"
import { getDataScope } from "@/lib/actions/data-scope"
import { getShowOrphanedRecords } from "@/lib/actions/orphaned-scope"
import { TimezoneProvider, DEFAULT_TIMEZONE } from "@/components/providers/timezone-context"
import { redirect } from "next/navigation"
import { getAppEnvironment } from "@/lib/env"

const DEFAULT_REFRESH_INTERVAL = 30_000

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [profile, userTimezone, scope, refreshIntervalRaw, showOrphaned] = await Promise.all([
    getCurrentProfile(),
    getSetting("user_timezone"),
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
    <TimezoneProvider timezone={userTimezone || DEFAULT_TIMEZONE}>
      <div className="flex h-screen overflow-hidden">
        <Sidebar profile={profile} scope={scope} env={env} showOrphaned={showOrphaned} />
        <main className="app-privacy-scope flex-1 overflow-y-auto bg-background">
          {children}
        </main>
        <AutoRefresh interval={Number.isFinite(refreshInterval) ? refreshInterval : DEFAULT_REFRESH_INTERVAL} />
      </div>
    </TimezoneProvider>
  )
}
