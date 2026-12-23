import { getSetting, getSettingsMap, getDataStats, getGlobalSetting } from "@/features/settings/actions"
import { HOUSEHOLD_NAME_KEY, TIMEZONE_KEY } from "@/lib/constants"
import { getLargeAmountAvgsByWindow } from "@/features/transactions/queries"
import { SettingsSistema } from "@/features/settings/ui/settings-sistema"

export default async function SistemaPage() {
  const [interval, settings, stats, avgsByWindow, householdName, householdTimezone] = await Promise.all([
    getSetting("auto_refresh_interval"),
    getSettingsMap(),
    getDataStats(),
    getLargeAmountAvgsByWindow(),
    getGlobalSetting(HOUSEHOLD_NAME_KEY),
    // Edit the global zone, not the admin's merged personal override.
    getGlobalSetting(TIMEZONE_KEY),
  ])

  return (
    <SettingsSistema
      currentInterval={interval ?? "60000"}
      householdName={householdName}
      householdTimezone={householdTimezone}
      settings={settings}
      stats={stats}
      avgsByWindow={avgsByWindow}
    />
  )
}
