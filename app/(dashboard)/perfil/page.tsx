import { Header } from "@/components/layout/header"
import { getCurrentProfile, getCurrentUser } from "@/lib/actions/profiles"
import { ProfileForm } from "@/components/perfil/profile-form"
import { ChangePasswordCard } from "@/components/perfil/change-password-card"
import { redirect } from "next/navigation"

export default async function PerfilPage() {
  const [profile, user] = await Promise.all([getCurrentProfile(), getCurrentUser()])

  if (!profile) redirect("/auth/login")

  return (
    <div className="flex flex-1 flex-col">
      <Header title="Mi perfil" subtitle="Tu información personal y preferencias de cuenta" />
      <div className="mx-auto w-full max-w-[1100px] flex-1 space-y-8 p-4 sm:p-6 lg:p-8">
        <h2 className="tri-section-heading">01 — Identidad</h2>
        <ProfileForm profile={profile} email={user?.email ?? ""} />
        <h2 className="tri-section-heading">02 — Seguridad</h2>
        <div>
          <ChangePasswordCard />
        </div>
      </div>
    </div>
  )
}
