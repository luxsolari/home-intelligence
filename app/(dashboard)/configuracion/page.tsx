import { Header } from "@/components/layout/header"
import { getSettingsMap } from "@/lib/actions/settings"
import { getAllCategories, getCategoryUsageCounts } from "@/lib/actions/categories"
import { getAllProfiles, getCurrentProfile } from "@/lib/actions/profiles"
import { getLargeAmountAvgsByWindow } from "@/lib/actions/transactions"
import { SettingsClient } from "./settings-client"

export default async function ConfiguracionPage() {
  const [settings, categories, usageCounts, profiles, currentProfile, avgsByWindow] = await Promise.all([
    getSettingsMap(),
    getAllCategories(),
    getCategoryUsageCounts(),
    getAllProfiles(),
    getCurrentProfile(),
    getLargeAmountAvgsByWindow(),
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
          profiles={profiles}
          currentUserId={currentUserId}
          isAdmin={isAdmin}
          avgsByWindow={avgsByWindow}
        />
      </div>
    </div>
  )
}
