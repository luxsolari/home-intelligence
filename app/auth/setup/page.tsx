import { redirect } from "next/navigation"
import { isOnboardingComplete } from "@/features/people/registration"
import { getCurrentProfile } from "@/features/people/profiles"
import { getGlobalSetting } from "@/features/settings/actions"
import { SETUP_COMPLETED_KEY } from "@/lib/constants"
import { FirstAdminForm } from "@/features/people/ui/setup-flow"
import { SetupWizard } from "@/features/people/ui/setup-flow"

export const metadata = {
  title: "Configuración inicial",
}

/** Public admin creation, then resumable admin setup until setup_completed. */
export default async function SetupPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>
}) {
  const params = await searchParams

  if (!(await isOnboardingComplete())) {
    return <FirstAdminForm errorCode={params.error ?? null} />
  }

  const profile = await getCurrentProfile()
  if (!profile) {
    redirect("/auth/login")
  }
  if (profile.role !== "admin") {
    redirect("/")
  }
  if ((await getGlobalSetting(SETUP_COMPLETED_KEY)) === "true") {
    redirect("/")
  }

  return <SetupWizard adminName={profile.full_name} />
}
