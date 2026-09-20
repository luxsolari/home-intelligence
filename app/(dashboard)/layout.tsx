import type React from "react"
import { Sidebar } from "@/components/layout/sidebar"
import { DemoBanner } from "@/components/demo/demo-banner"
import { isDemoMode } from "@/lib/demo"
import { MobileNavigation } from "@/components/layout/mobile-navigation"
import { AutoRefresh } from "@/components/layout/auto-refresh"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { getGlobalSetting } from "@/lib/actions/settings"
import { HOUSEHOLD_NAME_KEY, SETUP_COMPLETED_KEY } from "@/lib/constants"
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
  const [profile, userTimezone, userTimeFormat, scope, refreshIntervalRaw, showOrphaned, setupCompleted, householdName] = await Promise.all([
    getCurrentProfile(),
    getSetting("user_timezone"),
    getSetting("time_format"),
    getDataScope(),
    getSetting("auto_refresh_interval"),
    getShowOrphanedRecords(),
    getGlobalSetting(SETUP_COMPLETED_KEY),
    getGlobalSetting(HOUSEHOLD_NAME_KEY),
  ])

  if (!profile) {
    redirect("/auth/login")
  }

  // An admin who created their account but never finished the first-run wizard
  // would otherwise land on an unconfigured dashboard with no way back to it.
  // Households that predate the wizard are marked complete by migration 098.
  if (profile.role === "admin" && setupCompleted !== "true") {
    redirect("/auth/setup")
  }

  const refreshInterval = refreshIntervalRaw !== null
    ? Number.parseInt(refreshIntervalRaw, 10)
    : DEFAULT_REFRESH_INTERVAL

  const env = getAppEnvironment()

  return (
    <TimeFormatProvider timeFormat={userTimeFormat || DEFAULT_TIME_FORMAT}>
      <TimezoneProvider timezone={userTimezone || DEFAULT_TIMEZONE}>
        <div className="flex h-screen overflow-hidden">
          <Sidebar profile={profile} scope={scope} env={env} showOrphaned={showOrphaned} householdName={householdName} />
          <div className="flex min-w-0 flex-1 flex-col">
            {isDemoMode() && <DemoBanner />}
            <MobileNavigation profile={profile} scope={scope} env={env} showOrphaned={showOrphaned} householdName={householdName} />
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
