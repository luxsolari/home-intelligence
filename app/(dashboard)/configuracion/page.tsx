import { Header } from "@/components/layout/navigation"
import { getSettingsMap } from "@/features/settings/actions"
import { getAllCategories, getCategoryUsageCounts } from "@/features/transactions/categories"
import { getAllProfiles, getCurrentProfile } from "@/features/people/profiles"
import { SettingsClient } from "@/features/settings/ui/settings-client"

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
