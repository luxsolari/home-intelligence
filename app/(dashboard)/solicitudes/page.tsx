import { Header } from "@/components/layout/header"
import { getMyRequests } from "@/lib/actions/solicitudes"
import { MyRequests } from "@/components/solicitudes/my-requests"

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
