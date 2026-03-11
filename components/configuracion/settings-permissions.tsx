"use client"

import { useState, useTransition } from "react"
import { useToast } from "@/hooks/use-toast"
import { upsertMemberPermission, deleteMemberPermission } from "@/lib/actions/member-permissions"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Loader2 } from "lucide-react"
import type { EditMode, MemberPermission } from "@/lib/types"
import type { Profile } from "@/lib/actions/profiles"

const EDIT_MODE_LABELS: Record<EditMode, string> = {
  allow:   "Permitir",
  request: "Solicitar aprobación",
  block:   "Bloquear",
}

const RESOURCE_LABELS: Record<string, string> = {
  transaction:  "Transacciones",
  subscription: "Suscripciones",
}

interface SettingsPermissionsProps {
  permissions: MemberPermission[]
  profiles: Profile[]  // perfiles no-admin
}

type ResourceType = "transaction" | "subscription"

function GlobalPermissionRow({
  resourceType,
  permissions,
  onSave,
}: {
  resourceType: ResourceType
  permissions: MemberPermission[]
  onSave: (mode: EditMode) => Promise<void>
}) {
  const global = permissions.find((p) => p.user_id === null && p.resource_type === resourceType)
  const [value, setValue] = useState<EditMode>(global?.edit_mode ?? "allow")
  const [pending, startTransition] = useTransition()

  const handleChange = (next: EditMode) => {
    setValue(next)
    startTransition(async () => { await onSave(next) })
  }

  return (
    <div className="flex items-center justify-between py-3">
      <span className="text-sm font-medium">{RESOURCE_LABELS[resourceType]}</span>
      <div className="flex items-center gap-2">
        {pending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
        <Select value={value} onValueChange={(v) => handleChange(v as EditMode)}>
          <SelectTrigger className="w-48 h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {(Object.entries(EDIT_MODE_LABELS) as [EditMode, string][]).map(([mode, label]) => (
              <SelectItem key={mode} value={mode} className="text-xs">{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}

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
  onSave: (mode: EditMode) => Promise<void>
  onReset: () => Promise<void>
}) {
  const perUser = permissions.find((p) => p.user_id === profile.id && p.resource_type === resourceType)
  const global = permissions.find((p) => p.user_id === null && p.resource_type === resourceType)
  const effectiveDefault = global?.edit_mode ?? "allow"

  const [value, setValue] = useState<EditMode | "">(perUser?.edit_mode ?? "")
  const [pending, startTransition] = useTransition()

  const handleChange = (next: EditMode | "reset") => {
    if (next === "reset") {
      setValue("")
      startTransition(async () => { await onReset() })
    } else {
      setValue(next)
      startTransition(async () => { await onSave(next) })
    }
  }

  return (
    <div className="flex items-center justify-between py-1.5">
      <span className="text-xs text-muted-foreground">{RESOURCE_LABELS[resourceType]}</span>
      <div className="flex items-center gap-2">
        {pending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
        {!perUser && (
          <span className="text-xs text-muted-foreground italic">
            (global: {EDIT_MODE_LABELS[effectiveDefault]})
          </span>
        )}
        <Select
          value={value || "__default__"}
          onValueChange={(v) => handleChange(v === "__default__" ? "reset" : v as EditMode)}
        >
          <SelectTrigger className="w-48 h-7 text-xs">
            <SelectValue placeholder="Usar global" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__default__" className="text-xs text-muted-foreground">Usar global</SelectItem>
            {(Object.entries(EDIT_MODE_LABELS) as [EditMode, string][]).map(([mode, label]) => (
              <SelectItem key={mode} value={mode} className="text-xs">{label}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  )
}

export function SettingsPermissions({ permissions, profiles }: SettingsPermissionsProps) {
  const { toast } = useToast()

  const saveGlobal = async (resourceType: ResourceType, mode: EditMode) => {
    const result = await upsertMemberPermission(null, resourceType, mode)
    if (!result.success) {
      toast({ title: "Error", description: result.error, variant: "destructive" })
    }
  }

  const savePerUser = async (userId: string, resourceType: ResourceType, mode: EditMode) => {
    const result = await upsertMemberPermission(userId, resourceType, mode)
    if (!result.success) {
      toast({ title: "Error", description: result.error, variant: "destructive" })
    }
  }

  const resetPerUser = async (userId: string, resourceType: ResourceType) => {
    const result = await deleteMemberPermission(userId, resourceType)
    if (!result.success) {
      toast({ title: "Error", description: result.error, variant: "destructive" })
    }
  }

  const nonAdminProfiles = profiles.filter((p) => p.role !== "admin")

  return (
    <div className="space-y-8">
      {/* Globales */}
      <div>
        <h3 className="text-sm font-semibold mb-1">Valores globales</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Define el comportamiento predeterminado para todos los miembros que no tienen una excepción configurada.
        </p>
        <div className="rounded-lg border divide-y">
          {(["transaction", "subscription"] as ResourceType[]).map((type) => (
            <div key={type} className="px-4">
              <GlobalPermissionRow
                resourceType={type}
                permissions={permissions}
                onSave={(mode) => saveGlobal(type, mode)}
              />
            </div>
          ))}
        </div>
      </div>

      {/* Por usuario */}
      <div>
        <h3 className="text-sm font-semibold mb-1">Excepciones por usuario</h3>
        <p className="text-xs text-muted-foreground mb-3">
          Configura un comportamiento distinto al global para usuarios específicos. &quot;Usar global&quot; elimina la excepción.
        </p>
        {nonAdminProfiles.length === 0 ? (
          <div className="rounded-lg border bg-muted/20 p-6 text-center text-sm text-muted-foreground">
            No hay miembros para configurar excepciones.
          </div>
        ) : (
          <div className="rounded-lg border divide-y">
            {nonAdminProfiles.map((profile) => (
              <div key={profile.id} className="px-4 py-3">
                <div className="flex items-center gap-2 mb-1">
                  <div
                    className="h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-semibold text-white shrink-0"
                    style={{ backgroundColor: profile.avatar_color || "#6b7280" }}
                  >
                    {profile.full_name?.[0]?.toUpperCase() ?? "?"}
                  </div>
                  <span className="text-sm font-medium">{profile.full_name}</span>
                  <Badge variant="outline" className="text-[10px] h-4">{profile.role}</Badge>
                </div>
                <div className="ml-7 space-y-0.5">
                  {(["transaction", "subscription"] as ResourceType[]).map((type) => (
                    <UserPermissionRow
                      key={type}
                      profile={profile}
                      resourceType={type}
                      permissions={permissions}
                      onSave={(mode) => savePerUser(profile.id, type, mode)}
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
