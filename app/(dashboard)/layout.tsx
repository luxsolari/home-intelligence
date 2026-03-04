import type React from "react"
import { Sidebar } from "@/components/layout/sidebar"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { redirect } from "next/navigation"

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  console.log("[v0] Dashboard layout - fetching profile...")
  const profile = await getCurrentProfile()
  console.log("[v0] Dashboard layout - profile result:", profile ? profile.full_name : "null")

  if (!profile) {
    console.log("[v0] Dashboard layout - no profile, redirecting to login")
    redirect("/auth/login")
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <Sidebar profile={profile} />
      <main className="app-privacy-scope flex-1 overflow-y-auto bg-background">{children}</main>
    </div>
  )
}
