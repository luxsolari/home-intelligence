import { Header } from "@/components/layout/header"
import { getPendingDeletions } from "@/lib/actions/pending-deletions"
import { PendingRequests } from "@/components/admin/pending-requests"

export default async function SolicitudesPage() {
  const result = await getPendingDeletions()
  const pendingDeletions = result.data ?? []

  return (
    <div className="flex flex-1 flex-col">
      <Header title="Solicitudes" subtitle="Solicitudes pendientes de aprobación" />
      <div className="flex-1 p-6">
        <PendingRequests pendingDeletions={pendingDeletions} />
      </div>
    </div>
  )
}
