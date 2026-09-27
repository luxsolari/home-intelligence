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

/**
 * First-run setup, in two halves.
 *
 * While no profile exists the page is public and creates the household's
 * admin. Once one does, the same URL continues as the admin-only wizard, and
 * it stops being reachable at all once SETUP_COMPLETED_KEY is set — so an
 * interrupted setup can be resumed by coming back here.
 */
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
