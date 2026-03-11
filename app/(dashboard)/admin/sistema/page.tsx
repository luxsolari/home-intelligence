import { getSetting } from "@/lib/actions/settings"
import { SettingsSistema } from "@/components/admin/settings-sistema"

export default async function SistemaPage() {
  const interval = await getSetting("auto_refresh_interval")
  return <SettingsSistema currentInterval={interval ?? "30000"} />
}
