import { Header } from "@/components/layout/navigation"
import { getMyRequests } from "@/features/requests/actions"
import { MyRequests } from "@/features/requests/ui/requests"

export default async function SolicitudesPage() {
  const result = await getMyRequests()

  return (
    <div className="flex flex-col">
      <Header title="Mis Solicitudes" subtitle="Historial de solicitudes de edición y eliminación" />
      <div className="p-6">
        <MyRequests requests={result.data ?? []} />
      </div>
    </div>
  )
}
