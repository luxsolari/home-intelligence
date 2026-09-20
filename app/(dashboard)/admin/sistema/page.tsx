import { getSetting, getSettingsMap, getDataStats, getGlobalSetting } from "@/lib/actions/settings"
import { HOUSEHOLD_NAME_KEY } from "@/lib/constants"
import { getLargeAmountAvgsByWindow } from "@/lib/actions/transactions"
import { SettingsSistema } from "@/components/admin/settings-sistema"

export default async function SistemaPage() {
  const [interval, settings, stats, avgsByWindow, householdName] = await Promise.all([
    getSetting("auto_refresh_interval"),
    getSettingsMap(),
    getDataStats(),
    getLargeAmountAvgsByWindow(),
    getGlobalSetting(HOUSEHOLD_NAME_KEY),
  ])

  return (
    <SettingsSistema
      currentInterval={interval ?? "30000"}
      householdName={householdName}
      settings={settings}
      stats={stats}
      avgsByWindow={avgsByWindow}
    />
  )
}
