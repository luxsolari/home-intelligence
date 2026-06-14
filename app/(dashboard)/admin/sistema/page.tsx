import { getSetting, getSettingsMap, getDataStats } from "@/lib/actions/settings"
import { SettingsSistema } from "@/components/admin/settings-sistema"

export default async function SistemaPage() {
  const [interval, settings, stats] = await Promise.all([
    getSetting("auto_refresh_interval"),
    getSettingsMap(),
    getDataStats(),
  ])

  return (
    <SettingsSistema
      currentInterval={interval ?? "30000"}
      settings={settings}
      stats={stats}
    />
  )
}
