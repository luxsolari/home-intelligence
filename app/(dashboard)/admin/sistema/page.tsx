import { getSetting, getSettingsMap, getDataStats } from "@/lib/actions/settings"
import { getLargeAmountAvgsByWindow } from "@/lib/actions/transactions"
import { SettingsSistema } from "@/components/admin/settings-sistema"

export default async function SistemaPage() {
  const [interval, settings, stats, avgsByWindow] = await Promise.all([
    getSetting("auto_refresh_interval"),
    getSettingsMap(),
    getDataStats(),
    getLargeAmountAvgsByWindow(),
  ])

  return (
    <SettingsSistema
      currentInterval={interval ?? "30000"}
      settings={settings}
      stats={stats}
      avgsByWindow={avgsByWindow}
    />
  )
}
