"use client"

import { useState, useMemo } from "react"
import { UserAvatarBadge } from "@/components/ui/user-avatar-badge"
import { RoleBadge } from "@/components/ui/role-badge"
import { Input } from "@/components/ui/input"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { formatDateCompactAR } from "@/lib/utils"
import { Search } from "lucide-react"
import type { Profile } from "@/lib/actions/profiles"

interface SettingsUsuariosProps {
  profiles: Profile[]
  currentUserId: string
}

export function SettingsUsuarios({ profiles, currentUserId }: SettingsUsuariosProps) {
  const [search, setSearch] = useState("")
  const [roleFilter, setRoleFilter] = useState<string>("all")

  const filtered = useMemo(() => {
    return profiles.filter((p) => {
      const matchesSearch = p.full_name.toLowerCase().includes(search.toLowerCase())
      const matchesRole = roleFilter === "all" || p.role === roleFilter
      return matchesSearch && matchesRole
    })
  }, [profiles, search, roleFilter])

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-display text-lg font-semibold">Directorio</h3>
        <p className="text-sm text-muted-foreground">Miembros del hogar y sus roles</p>
      </div>

      {/* Role legend */}
      <div className="rounded-lg border bg-muted/20 p-4 text-xs text-muted-foreground space-y-1">
        <p className="font-medium text-foreground mb-2">Permisos por rol</p>
        <p><span className="font-semibold text-expense">Admin</span> — acceso completo; gestiona usuarios, configuración y todos los datos</p>
        <p><span className="font-semibold text-income">Miembro</span> — crea y edita sus propios registros; las eliminaciones requieren aprobación</p>
        <p><span className="font-semibold text-foreground">Espectador</span> — solo lectura; no puede crear ni modificar datos</p>
      </div>

      {/* Search + filter */}
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground pointer-events-none" />
          <Input
            placeholder="Buscar usuario…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        <Select value={roleFilter} onValueChange={setRoleFilter}>
          <SelectTrigger className="w-full sm:w-40">
            <SelectValue placeholder="Rol" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Todos los roles</SelectItem>
            <SelectItem value="admin">Admin</SelectItem>
            <SelectItem value="member">Miembro</SelectItem>
            <SelectItem value="viewer">Espectador</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* User list */}
      <div className="space-y-3">
        {filtered.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-6">No hay usuarios que coincidan con la búsqueda.</p>
        ) : (
          filtered.map((profile) => {
            const isCurrentUser = profile.id === currentUserId
            return (
              <div key={profile.id} className="flex items-center justify-between rounded-lg border bg-card p-4">
                <div className="flex items-center gap-3">
                  <UserAvatarBadge
                    name={profile.full_name}
                    color={profile.avatar_color}
                    avatarUrl={profile.avatar_url}
                    size="lg"
                  />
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
          })
        )}
      </div>
    </div>
  )
}
