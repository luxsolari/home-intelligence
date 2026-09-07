import { redirect } from "next/navigation"
import { getAllProfiles, getCurrentProfile } from "@/lib/actions/profiles"
import { UsersManagement } from "@/components/admin/users-management"

export default async function UsuariosAdminPage() {
  const [profiles, currentProfile] = await Promise.all([
    getAllProfiles(),
    getCurrentProfile(),
  ])

  // En una request no autenticada, esta página se renderiza en paralelo con el
  // redirect del layout, por lo que currentProfile puede ser null. Replicamos
  // el guard de los layouts en vez de asumir que nunca lo es.
  if (!currentProfile) {
    redirect("/auth/login")
  }

  return <UsersManagement profiles={profiles} currentUserId={currentProfile.id} />
}
