import { Header } from "@/components/layout/header"
import { getAllProfiles } from "@/lib/actions/profiles"
import { getMemberPermissions } from "@/lib/actions/member-permissions"
import { SettingsPermissions } from "@/components/configuracion/settings-permissions"

export default async function PermisosAdminPage() {
  const [profiles, permissionsResult] = await Promise.all([
    getAllProfiles(),
    getMemberPermissions(),
  ])

  return (
    <div className="flex flex-1 flex-col">
      <Header title="Permisos" subtitle="Control de acceso para miembros y espectadores" />
      <div className="flex-1 p-6 max-w-2xl">
        <SettingsPermissions
          permissions={permissionsResult.data ?? []}
          profiles={profiles}
        />
      </div>
    </div>
  )
}
