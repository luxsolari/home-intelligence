import { Header } from "@/components/layout/header"
import { getPendingDeletions } from "@/lib/actions/pending-deletions"
import { getPendingEdits } from "@/lib/actions/pending-edits"
import { PendingRequests } from "@/components/admin/pending-requests"
import { PendingEditsSection } from "@/components/admin/pending-edits-section"

export default async function SolicitudesPage() {
  const [deletionsResult, editsResult] = await Promise.all([
    getPendingDeletions(),
    getPendingEdits(),
  ])

  return (
    <div className="flex flex-1 flex-col">
      <Header title="Solicitudes" subtitle="Solicitudes pendientes de aprobación" />
      <div className="flex-1 space-y-8 p-6">
        <div>
          <h2 className="mb-4 font-serif text-base font-semibold">Ediciones pendientes</h2>
          <PendingEditsSection pendingEdits={editsResult.data ?? []} />
        </div>
        <div>
          <h2 className="mb-4 font-serif text-base font-semibold">Eliminaciones pendientes</h2>
          <PendingRequests pendingDeletions={deletionsResult.data ?? []} />
        </div>
      </div>
    </div>
  )
}
