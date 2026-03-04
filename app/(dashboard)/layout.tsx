import type React from "react"
import { Sidebar } from "@/components/layout/sidebar"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { redirect } from "next/navigation"

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const profile = await getCurrentProfile()

  if (!profile) {
    redirect("/auth/login")
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar profile={profile} />
      <main className="app-privacy-scope flex-1 overflow-y-auto bg-background">{children}</main>
    </div>
  )
}
