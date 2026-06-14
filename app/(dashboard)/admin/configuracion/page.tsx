import { getSettingsMap, getDataStats } from "@/lib/actions/settings"
import { AdminSettingsClient } from "@/components/admin/admin-settings-client"

export default async function AdminConfiguracionPage() {
  const [settings, stats] = await Promise.all([
    getSettingsMap(),
    getDataStats(),
  ])

  return (
    <div className="space-y-1">
      <h2 className="font-serif text-lg font-semibold">Configuración del sistema</h2>
      <p className="text-sm text-muted-foreground">Proyecciones, cotizaciones y mantenimiento de datos</p>
      <div className="pt-4">
        <AdminSettingsClient settings={settings} stats={stats} />
      </div>
    </div>
  )
}
