"use client"

import { UserAvatarBadge } from "@/components/ui/user-avatar-badge"
import { RoleBadge } from "@/components/ui/role-badge"
import { formatDateCompactAR } from "@/lib/utils"
import type { Profile } from "@/lib/actions/profiles"

interface SettingsUsuariosProps {
  profiles: Profile[]
  currentUserId: string
}

export function SettingsUsuarios({ profiles, currentUserId }: SettingsUsuariosProps) {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-serif text-lg font-semibold">Usuarios</h3>
        <p className="text-sm text-muted-foreground">Miembros del hogar y sus roles</p>
      </div>

      {/* Role legend */}
      <div className="rounded-lg border bg-muted/20 p-4 text-xs text-muted-foreground space-y-1">
        <p className="font-medium text-foreground mb-2">Permisos por rol</p>
        <p><span className="font-semibold text-expense">Admin</span> — acceso completo; gestiona usuarios, configuración y todos los datos</p>
        <p><span className="font-semibold text-income">Miembro</span> — crea y edita sus propios registros; las eliminaciones requieren aprobación</p>
        <p><span className="font-semibold text-foreground">Espectador</span> — solo lectura; no puede crear ni modificar datos</p>
      </div>

      <div className="space-y-3">
        {profiles.map((profile) => {
          const isCurrentUser = profile.id === currentUserId
          return (
            <div key={profile.id} className="flex items-center justify-between rounded-lg border bg-card p-4">
              <div className="flex items-center gap-3">
                <UserAvatarBadge name={profile.full_name} color={profile.avatar_color} size="lg" />
                <div>
                  <p className="font-medium">
                    {profile.full_name}{" "}
                    {isCurrentUser && <span className="text-muted-foreground">(Vos)</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Registrado el {formatDateCompactAR(profile.created_at)}
                  </p>
                </div>
              </div>
              <RoleBadge role={profile.role} size="md" showIcon />
            </div>
          )
        })}
      </div>
    </div>
  )
}
