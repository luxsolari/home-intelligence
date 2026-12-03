import type React from "react"
import { getCurrentProfile } from "@/features/people/profiles"
import { redirect } from "next/navigation"
import { Header, AdminNav } from "@/components/layout/navigation"
import { Card } from "@/components/ui/display"
import { getAuditAvailability } from "@/features/audit/queries"

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const profile = await getCurrentProfile()
  if (!profile || profile.role !== "admin") {
    redirect("/")
  }
  const audit = await getAuditAvailability()

  return (
    <div className="flex flex-col">
      <Header title="Administración" subtitle="Panel de control para administradores" />
      <div className="mx-auto w-full max-w-[1500px] p-6 lg:p-8">
        <div className="flex flex-col gap-6 md:flex-row">
          <AdminNav showAudit={audit.status === "available"} />
          <Card className="min-w-0 flex-1 p-4 sm:p-6">
            {children}
          </Card>
        </div>
      </div>
    </div>
  )
}
