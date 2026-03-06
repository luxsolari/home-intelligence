import type React from "react"
import { Sidebar } from "@/components/layout/sidebar"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { getSetting } from "@/lib/actions/settings"
import { getDataScope } from "@/lib/actions/data-scope"
import { TimezoneProvider, DEFAULT_TIMEZONE } from "@/components/providers/timezone-context"
import { redirect } from "next/navigation"

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const [profile, userTimezone, scope] = await Promise.all([
    getCurrentProfile(),
    getSetting("user_timezone"),
    getDataScope(),
  ])

  if (!profile) {
    redirect("/auth/login")
  }

  return (
    <TimezoneProvider timezone={userTimezone || DEFAULT_TIMEZONE}>
      <div className="flex h-screen overflow-hidden">
        <Sidebar profile={profile} scope={scope} />
        <main className="app-privacy-scope flex-1 overflow-y-auto bg-background">{children}</main>
      </div>
    </TimezoneProvider>
  )
}
