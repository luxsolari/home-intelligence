import { getAllProfiles } from "@/lib/actions/profiles"
import { getMemberPermissions } from "@/lib/actions/member-permissions"
import { SettingsPermissions } from "@/components/configuracion/settings-permissions"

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
