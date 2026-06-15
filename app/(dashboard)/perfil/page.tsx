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
      <div className="flex-1 p-6">
        <ProfileForm profile={profile} email={user?.email ?? ""} />
        <div className="mt-6">
          <ChangePasswordCard />
        </div>
      </div>
    </div>
  )
}
