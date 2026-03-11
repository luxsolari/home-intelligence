import { Header } from "@/components/layout/header"
import { getSetting } from "@/lib/actions/settings"
import { SettingsSistema } from "@/components/admin/settings-sistema"

export default async function SistemaPage() {
  const interval = await getSetting("auto_refresh_interval")

  return (
    <div className="flex flex-1 flex-col">
      <Header title="Sistema" subtitle="Configuración global de la aplicación" />
      <div className="flex-1 p-6">
        <SettingsSistema currentInterval={interval ?? "30000"} />
      </div>
    </div>
  )
}
