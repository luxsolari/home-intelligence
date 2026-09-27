import { redirect } from "next/navigation"
import { getAllProfiles, getCurrentProfile } from "@/features/people/profiles"
import { listInvites } from "@/features/people/auth"
import { UsersManagement } from "@/features/people/ui/members"

export default async function UsuariosAdminPage() {
  const [profiles, currentProfile, invitesResult] = await Promise.all([
    getAllProfiles(),
    getCurrentProfile(),
    listInvites(),
  ])

  // This page may render before the layout redirects an anonymous request.
  // Guard the nullable profile here as well.
  if (!currentProfile) {
    redirect("/auth/login")
  }

  return (
    <UsersManagement
      profiles={profiles}
      currentUserId={currentProfile.id}
      invites={invitesResult.data ?? []}
    />
  )
}
