import { getAllProfiles } from "@/features/people/profiles"
import { getMemberPermissions } from "@/features/settings/member-permissions"
import { SettingsPermissions } from "@/features/settings/ui/settings-members"

export default async function PermisosAdminPage() {
  const [profiles, permissionsResult] = await Promise.all([
    getAllProfiles(),
    getMemberPermissions(),
  ])

  return (
    <SettingsPermissions
      permissions={permissionsResult.data ?? []}
      profiles={profiles}
    />
  )
}
