"use client"

import { useMemo, useState, useTransition } from "react"
import { Search, Loader2 } from "lucide-react"
import { Badge } from "@/components/ui/display"
import { RoleBadge, UserAvatarBadge } from "@/components/ui/display"
import { Input } from "@/components/ui/text-fields"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/pickers"
import { upsertMemberPermission, deleteMemberPermission } from "@/features/settings/member-permissions"
import type { Profile } from "@/features/people/profiles"
import { toast } from "@/lib/toast"
import type { EditMode, MemberPermission, OthersAdminEditMode } from "@/lib/types"
import { formatDateCompactAR } from "@/lib/utils"

// Member directory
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
      <div className="border bg-muted/20 p-4 text-xs text-muted-foreground space-y-1">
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
              <div key={profile.id} className="flex items-center justify-between border bg-card p-4">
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

// Permission grid
const EDIT_MODE_LABELS: Record<EditMode, string> = {
  allow:   "Permitir",
  request: "Solicitar aprobación",
  block:   "Bloquear",
}

const RESOURCE_LABELS: Record<string, string> = {
  transaction:  "Transacciones",
  subscription: "Suscripciones",
  category:     "Categorías",
  account:      "Cuentas",
  asset:        "Activos",
}

const RESOURCE_TYPES = ["transaction", "subscription", "category", "account", "asset"] as const

interface SettingsPermissionsProps {
  permissions: MemberPermission[]
  profiles: Profile[]
}

type ResourceType = (typeof RESOURCE_TYPES)[number]
type PermField = "own" | "others_member" | "others_admin"

// Cada fila es su propia grilla dentro del scroller horizontal, así que las
// columnas sólo se alinean entre filas si todas resuelven el mismo ancho.
const PERM_GRID = "grid min-w-[50rem] grid-cols-[minmax(9rem,1fr)_12.5rem_12.5rem_12.5rem] items-center gap-x-3 px-4"

// ── Reusable mode selector ────────────────────────────────────────────────────

function ModeSelect({
  value,
  onChange,
  pending,
  adminOnly = false,
  placeholder,
}: {
  value: EditMode | ""
  onChange: (mode: EditMode | "reset") => void
  pending: boolean
  adminOnly?: boolean
  placeholder?: string
}) {
  const modes: EditMode[] = adminOnly ? ["request", "block"] : ["allow", "request", "block"]

  return (
    <div className="flex items-center gap-1">
      <span className="flex h-3 w-3 shrink-0 items-center justify-center">
        {pending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
      </span>
      <Select
        value={value || "__default__"}
        onValueChange={(v) => onChange(v === "__default__" ? "reset" : v as EditMode)}
      >
        <SelectTrigger className="h-7 w-full min-w-0 text-xs">
          <SelectValue placeholder={placeholder ?? "Usar global"} />
        </SelectTrigger>
        <SelectContent>
          {placeholder === undefined && (
            <SelectItem value="__default__" className="text-xs text-muted-foreground">
              Usar global
            </SelectItem>
          )}
          {modes.map((mode) => (
            <SelectItem key={mode} value={mode} className="text-xs">
              {EDIT_MODE_LABELS[mode]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  )
}

// ── Column header row ─────────────────────────────────────────────────────────

function PermissionGridHeader() {
  return (
    <div className={`${PERM_GRID} border-b bg-muted/40 py-2`}>
      <span className="text-xs font-medium text-muted-foreground" />
      <span className="text-center text-xs font-medium text-muted-foreground">Registros propios</span>
      <span className="text-center text-xs font-medium text-muted-foreground">De miembros</span>
      <span className="text-center text-xs font-medium text-muted-foreground">De administradores</span>
    </div>
  )
}

// ── Global permission row (one per resource type) ─────────────────────────────

function GlobalPermissionRow({
  resourceType,
  permissions,
  onSave,
}: {
  resourceType: ResourceType
  permissions: MemberPermission[]
  onSave: (field: PermField, mode: EditMode) => Promise<void>
}) {
  const row = permissions.find((p) => p.user_id === null && p.resource_type === resourceType)

  const [ownMode,    setOwnMode]    = useState<EditMode>(row?.edit_mode               ?? "request")
  const [memberMode, setMemberMode] = useState<EditMode>(row?.others_member_edit_mode ?? "request")
  const [adminMode,  setAdminMode]  = useState<EditMode>(row?.others_admin_edit_mode  ?? "block")

  const [pendingOwn,    startOwn]    = useTransition()
  const [pendingMember, startMember] = useTransition()
  const [pendingAdmin,  startAdmin]  = useTransition()

  const handleOwn    = (m: EditMode | "reset") => { if (m === "reset") return; setOwnMode(m);    startOwn(async ()    => onSave("own",           m)) }
  const handleMember = (m: EditMode | "reset") => { if (m === "reset") return; setMemberMode(m); startMember(async () => onSave("others_member", m)) }
  const handleAdmin  = (m: EditMode | "reset") => { if (m === "reset") return; setAdminMode(m);  startAdmin(async ()  => onSave("others_admin",  m)) }

  return (
    <div className={`${PERM_GRID} py-3`}>
      <span className="text-sm font-medium">{RESOURCE_LABELS[resourceType]}</span>
      <ModeSelect value={ownMode}    onChange={handleOwn}    pending={pendingOwn}    placeholder="Seleccionar" />
      <ModeSelect value={memberMode} onChange={handleMember} pending={pendingMember} placeholder="Seleccionar" />
      <ModeSelect value={adminMode}  onChange={handleAdmin}  pending={pendingAdmin}  placeholder="Seleccionar" adminOnly />
    </div>
  )
}

// ── Per-user permission row (one per resource type per user) ──────────────────

function UserPermissionRow({
  profile,
  resourceType,
  permissions,
  onSave,
  onReset,
}: {
  profile: Profile
  resourceType: ResourceType
  permissions: MemberPermission[]
  onSave: (field: PermField, mode: EditMode) => Promise<void>
  onReset: (field: PermField) => Promise<void>
}) {
  const perUser = permissions.find((p) => p.user_id === profile.id && p.resource_type === resourceType)
  const global  = permissions.find((p) => p.user_id === null       && p.resource_type === resourceType)

  const [ownMode,    setOwnMode]    = useState<EditMode | "">(perUser?.edit_mode               ?? "")
  const [memberMode, setMemberMode] = useState<EditMode | "">(perUser?.others_member_edit_mode ?? "")
  const [adminMode,  setAdminMode]  = useState<EditMode | "">(perUser?.others_admin_edit_mode  ?? "")

  const [pendingOwn,    startOwn]    = useTransition()
  const [pendingMember, startMember] = useTransition()
  const [pendingAdmin,  startAdmin]  = useTransition()

  const handle = (
    field: PermField,
    setter: (v: EditMode | "") => void,
    starter: (fn: () => Promise<void>) => void,
  ) => (m: EditMode | "reset") => {
    if (m === "reset") { setter(""); starter(async () => onReset(field)) }
    else               { setter(m);  starter(async () => onSave(field, m)) }
  }

  const globalOwn    = global?.edit_mode               ?? "request"
  const globalMember = global?.others_member_edit_mode ?? "request"
  const globalAdmin  = global?.others_admin_edit_mode  ?? "block"

  return (
    <div className={`${PERM_GRID} py-2`}>
      <span className="text-xs text-muted-foreground">{RESOURCE_LABELS[resourceType]}</span>
      <div className="flex flex-col items-end gap-0.5">
        {!perUser && <span className="text-[10px] text-muted-foreground italic">(global: {EDIT_MODE_LABELS[globalOwn]})</span>}
        <ModeSelect value={ownMode}    onChange={handle("own",           setOwnMode,    startOwn)}    pending={pendingOwn} />
      </div>
      <div className="flex flex-col items-end gap-0.5">
        {!perUser && <span className="text-[10px] text-muted-foreground italic">(global: {EDIT_MODE_LABELS[globalMember]})</span>}
        <ModeSelect value={memberMode} onChange={handle("others_member", setMemberMode, startMember)} pending={pendingMember} />
      </div>
      <div className="flex flex-col items-end gap-0.5">
        {!perUser && <span className="text-[10px] text-muted-foreground italic">(global: {EDIT_MODE_LABELS[globalAdmin as OthersAdminEditMode]})</span>}
        <ModeSelect value={adminMode}  onChange={handle("others_admin",  setAdminMode,  startAdmin)}  pending={pendingAdmin} adminOnly />
      </div>
    </div>
  )
}

// ── Main component ────────────────────────────────────────────────────────────

export function SettingsPermissions({ permissions, profiles }: SettingsPermissionsProps) {

  const saveGlobal = async (resourceType: ResourceType, field: PermField, mode: EditMode) => {
    const result = await upsertMemberPermission(null, resourceType, field, mode)
    if (!result.success) toast({ title: "Error", description: result.error, variant: "destructive" })
  }

  const savePerUser = async (userId: string, resourceType: ResourceType, field: PermField, mode: EditMode) => {
    const result = await upsertMemberPermission(userId, resourceType, field, mode)
    if (!result.success) toast({ title: "Error", description: result.error, variant: "destructive" })
  }

  const resetPerUser = async (userId: string, resourceType: ResourceType) => {
    const result = await deleteMemberPermission(userId, resourceType)
    if (!result.success) toast({ title: "Error", description: result.error, variant: "destructive" })
  }

  const nonAdminProfiles = profiles.filter((p) => p.role !== "admin")

  return (
    <div className="space-y-8">
      {/* Globales */}
      <div>
        <h3 className="tri-section-heading mb-2">Valores globales</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Define el comportamiento predeterminado para todos los miembros sin excepción configurada.
        </p>
        <div className="border overflow-x-auto">
          <PermissionGridHeader />
          <div className="divide-y">
            {RESOURCE_TYPES.map((type) => (
              <GlobalPermissionRow
                key={type}
                resourceType={type}
                permissions={permissions}
                onSave={(field, mode) => saveGlobal(type, field, mode)}
              />
            ))}
          </div>
        </div>
      </div>

      {/* Por usuario */}
      <div>
        <h3 className="tri-section-heading mb-2">Excepciones por usuario</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Configura un comportamiento distinto al global para usuarios específicos.
          &quot;Usar global&quot; elimina la excepción del usuario.
        </p>
        {nonAdminProfiles.length === 0 ? (
          <div className="border bg-muted/20 p-6 text-center text-sm text-muted-foreground">
            No hay miembros para configurar excepciones.
          </div>
        ) : (
          <div className="border overflow-x-auto">
            {nonAdminProfiles.map((profile, idx) => (
              <div key={profile.id} className={idx > 0 ? "border-t" : ""}>
                <div className="flex items-center gap-2 px-4 pt-3 pb-1">
                  <div
                    className="h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                    style={{ backgroundColor: profile.avatar_color || "#6b7280" }}
                  >
                    {profile.full_name?.[0]?.toUpperCase() ?? "?"}
                  </div>
                  <span className="text-sm font-medium">{profile.full_name}</span>
                  <Badge variant="outline" className="text-[10px] h-4">{profile.role}</Badge>
                </div>
                <PermissionGridHeader />
                <div className="divide-y">
                  {RESOURCE_TYPES.map((type) => (
                    <UserPermissionRow
                      key={type}
                      profile={profile}
                      resourceType={type}
                      permissions={permissions}
                      onSave={(field, mode) => savePerUser(profile.id, type, field, mode)}
                      onReset={() => resetPerUser(profile.id, type)}
                    />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
