import { getAllProfiles, getCurrentProfile } from "@/lib/actions/profiles"
import { UsersManagement } from "@/components/admin/users-management"

export default async function UsuariosAdminPage() {
  const [profiles, currentProfile] = await Promise.all([
    getAllProfiles(),
    getCurrentProfile(),
  ])

  return <UsersManagement profiles={profiles} currentUserId={currentProfile!.id} />
}
