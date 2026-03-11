import type React from "react"
import { getCurrentProfile } from "@/lib/actions/profiles"
import { redirect } from "next/navigation"
import { AdminNav } from "@/components/admin/admin-nav"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile()
  if (!profile || profile.role !== "admin") {
    redirect("/")
  }
  return (
    <>
      <AdminNav />
      {children}
    </>
  )
}
