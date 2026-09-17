import { Header } from "@/components/layout/header"
import { getSettingsMap } from "@/lib/actions/settings"
import { getAllCategories, getCategoryUsageCounts } from "@/lib/actions/categories"
import { getAllProfiles, getCurrentProfile } from "@/lib/actions/profiles"
import { SettingsClient } from "./settings-client"

export default async function ConfiguracionPage() {
  const [settings, categories, usageCounts, profiles, currentProfile] = await Promise.all([
    getSettingsMap(),
    getAllCategories(),
    getCategoryUsageCounts(),
    getAllProfiles(),
    getCurrentProfile(),
  ])

  const currentUserId = currentProfile?.id || ""
  const isAdmin = currentProfile?.role === "admin"

  return (
    <div className="flex flex-col">
      <Header title="Configuración" subtitle="Preferencias y ajustes de la aplicación" />
      <div className="mx-auto w-full max-w-[1400px] p-6 lg:p-8">
        <SettingsClient
          settings={settings}
          categories={categories}
          usageCounts={usageCounts}
          profiles={profiles}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
        />
      </div>
    </div>
  )
}
