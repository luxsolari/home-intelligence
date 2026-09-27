import { getSetting, getSettingsMap, getDataStats, getGlobalSetting } from "@/features/settings/actions"
import { HOUSEHOLD_NAME_KEY, TIMEZONE_KEY } from "@/lib/constants"
import { getLargeAmountAvgsByWindow } from "@/features/transactions/reports"
import { SettingsSistema } from "@/features/settings/ui/settings-sistema"

export default async function SistemaPage() {
  const [interval, settings, stats, avgsByWindow, householdName, householdTimezone] = await Promise.all([
    getSetting("auto_refresh_interval"),
    getSettingsMap(),
    getDataStats(),
    getLargeAmountAvgsByWindow(),
    getGlobalSetting(HOUSEHOLD_NAME_KEY),
    // The GLOBAL value, not settings.user_timezone: getSettingsMap() layers a
    // per-user override on top, and this control edits the household setting
    // that date-only values are recorded against. Showing the merged value
    // would let an admin with an override edit a number they cannot see.
    getGlobalSetting(TIMEZONE_KEY),
  ])

  return (
    <SettingsSistema
      currentInterval={interval ?? "30000"}
      householdName={householdName}
      householdTimezone={householdTimezone}
      settings={settings}
      stats={stats}
      avgsByWindow={avgsByWindow}
    />
  )
}
