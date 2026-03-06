import { Header } from "@/components/layout/header"
import { getAllProfiles, getCurrentProfile } from "@/lib/actions/profiles"
import { UsersManagement } from "@/components/admin/users-management"

export default async function UsuariosAdminPage() {
  const [profiles, currentProfile] = await Promise.all([
    getAllProfiles(),
    getCurrentProfile(),
  ])

  return (
    <div className="flex flex-1 flex-col">
      <Header title="Usuarios" subtitle="Gestión de usuarios y permisos" />
      <div className="flex-1 p-6">
        <UsersManagement profiles={profiles} currentUserId={currentProfile!.id} />
      </div>
    </div>
  )
}
