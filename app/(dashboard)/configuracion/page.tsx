import { Header } from "@/components/layout/header"
import { getSettingsMap, getDataStats } from "@/lib/actions/settings"
import { getAllCategories, getCategoryUsageCounts } from "@/lib/actions/categories"
import { getAllProfiles, getCurrentProfile } from "@/lib/actions/profiles"
import { SettingsClient } from "./settings-client"

export default async function ConfiguracionPage() {
  const [settings, categories, usageCounts, stats, profiles, currentProfile] = await Promise.all([
    getSettingsMap(),
    getAllCategories(),
    getCategoryUsageCounts(),
    getDataStats(),
    getAllProfiles(),
    getCurrentProfile(),
  ])

  const currentUserId = currentProfile?.id || ""
  const isAdmin = currentProfile?.role === "admin"

  return (
    <div className="flex flex-col">
      <Header title="Configuracion" subtitle="Preferencias y ajustes de la aplicacion" />
      <div className="p-6">
        <SettingsClient
          settings={settings}
          categories={categories}
          usageCounts={usageCounts}
          stats={stats}
          profiles={profiles}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
        />
      </div>
    </div>
  )
}
