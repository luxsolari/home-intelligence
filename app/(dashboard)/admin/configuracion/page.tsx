import { getSettingsMap, getDataStats } from "@/lib/actions/settings"
import { AdminSettingsClient } from "@/components/admin/admin-settings-client"

export default async function AdminConfiguracionPage() {
  const [settings, stats] = await Promise.all([
    getSettingsMap(),
    getDataStats(),
  ])

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="font-serif text-2xl font-semibold">Configuración del Sistema</h1>
        <p className="text-sm text-muted-foreground">Proyecciones, cotizaciones y datos globales</p>
      </div>
      <AdminSettingsClient settings={settings} stats={stats} />
    </div>
  )
}
