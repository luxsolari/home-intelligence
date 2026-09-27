import { getPendingDeletions, getPendingEdits } from "@/features/requests/actions"
import { PendingEditsSection, PendingRequests } from "@/features/requests/ui/requests"

export default async function SolicitudesPage() {
  const [deletionsResult, editsResult] = await Promise.all([
    getPendingDeletions(),
    getPendingEdits(),
  ])

  return (
    <div className="space-y-8">
      <div>
        <h2 className="tri-section-heading mb-4">01 — Ediciones pendientes</h2>
        <PendingEditsSection pendingEdits={editsResult.data ?? []} />
      </div>
      <div>
        <h2 className="tri-section-heading mb-4">02 — Eliminaciones pendientes</h2>
        <PendingRequests pendingDeletions={deletionsResult.data ?? []} />
      </div>
    </div>
  )
}
