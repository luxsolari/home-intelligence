"use client"

import { useState } from "react"
import { Button } from "@/components/ui/button"
import { UserAvatarBadge } from "@/components/ui/user-avatar-badge"
import { RoleBadge } from "@/components/ui/role-badge"
import { updateUserRole, deleteUser, type Profile } from "@/lib/actions/profiles"
import { useToast } from "@/hooks/use-toast"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { Trash2, Loader2 } from "lucide-react"
import { useRouter } from "next/navigation"
import { formatDateCompactAR } from "@/lib/utils"
import type { UserRole } from "@/lib/types"

interface SettingsUsuariosProps {
  profiles: Profile[]
  currentUserId: string
  isAdmin: boolean
}

export function SettingsUsuarios({ profiles, currentUserId, isAdmin }: SettingsUsuariosProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [loading, setLoading] = useState<string | null>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [userToDelete, setUserToDelete] = useState<Profile | null>(null)

  const handleRoleChange = async (userId: string, newRole: UserRole) => {
    setLoading(userId)
    const result = await updateUserRole(userId, newRole)
    setLoading(null)
    if (result.success) {
      router.refresh()
      toast({ title: "Rol actualizado", description: "El rol del usuario se actualizó correctamente" })
    } else {
      toast({ title: "Error al actualizar rol", description: result.error, variant: "destructive" })
    }
  }

  const handleDeleteUser = async () => {
    if (!userToDelete) return
    setLoading(userToDelete.id)
    const result = await deleteUser(userToDelete.id)
    setLoading(null)
    setDeleteDialogOpen(false)
    setUserToDelete(null)
    if (result.success) {
      router.refresh()
      toast({ title: "Usuario eliminado", description: "El usuario y todos sus datos fueron eliminados" })
    } else {
      toast({ title: "Error al eliminar usuario", description: result.error, variant: "destructive" })
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-serif text-lg font-semibold">Usuarios</h3>
        <p className="text-sm text-muted-foreground">Usuarios registrados en la aplicación</p>
      </div>

      {/* Role legend */}
      <div className="rounded-lg border bg-muted/20 p-4 text-xs text-muted-foreground space-y-1">
        <p className="font-medium text-foreground mb-2">Permisos por rol</p>
        <p><span className="font-semibold text-expense">Admin</span> — acceso completo; gestiona usuarios, configuración y todos los datos</p>
        <p><span className="font-semibold text-income">Miembro</span> — crea y edita sus propios registros; las eliminaciones requieren aprobación; puede agregar categorías</p>
        <p><span className="font-semibold text-foreground">Espectador</span> — solo lectura; no puede crear ni modificar datos</p>
      </div>

      <div className="space-y-3">
        {profiles.map((profile) => {
          const isCurrentUser = profile.id === currentUserId
          const isLoading = loading === profile.id

          return (
            <div
              key={profile.id}
              className="flex items-center justify-between rounded-lg border bg-card p-4"
            >
              <div className="flex items-center gap-3">
                <UserAvatarBadge name={profile.full_name} color={profile.avatar_color} size="lg" />
                <div>
                  <p className="font-medium">
                    {profile.full_name} {isCurrentUser && <span className="text-muted-foreground">(Vos)</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Registrado el {formatDateCompactAR(profile.created_at)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {isAdmin && !isCurrentUser ? (
                  <Select
                    value={profile.role}
                    onValueChange={(value) => handleRoleChange(profile.id, value as UserRole)}
                    disabled={isLoading}
                  >
                    <SelectTrigger className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="member">Miembro</SelectItem>
                      <SelectItem value="viewer">Espectador</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <RoleBadge role={profile.role} size="md" showIcon />
                )}

                {isAdmin && !isCurrentUser && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setUserToDelete(profile)
                      setDeleteDialogOpen(true)
                    }}
                    disabled={isLoading}
                  >
                    {isLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4 text-expense" />
                    )}
                  </Button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar usuario</AlertDialogTitle>
            <AlertDialogDescription>
              Estas seguro que queres eliminar a <strong>{userToDelete?.full_name}</strong>? Esta accion no se
              puede deshacer y se eliminaran todos sus datos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteUser} className="bg-expense text-expense-foreground">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
    setLoading(userId)
    const result = await updateUserRole(userId, newRole)
    setLoading(null)
    if (result.success) {
      router.refresh()
      toast({ title: "Rol actualizado", description: "El rol del usuario se actualizó correctamente" })
    } else {
      toast({ title: "Error al actualizar rol", description: result.error, variant: "destructive" })
    }
  }

  const handleDeleteUser = async () => {
    if (!userToDelete) return
    setLoading(userToDelete.id)
    const result = await deleteUser(userToDelete.id)
    setLoading(null)
    setDeleteDialogOpen(false)
    setUserToDelete(null)
    if (result.success) {
      router.refresh()
      toast({ title: "Usuario eliminado", description: "El usuario y todos sus datos fueron eliminados" })
    } else {
      toast({ title: "Error al eliminar usuario", description: result.error, variant: "destructive" })
    }
  }

  const handleResolveDeletion = async (requestId: string, approve: boolean) => {
    setLoading(requestId)
    const result = await resolveDeletion(requestId, approve)
    setLoading(null)
    if (result.success) {
      router.refresh()
      toast({
        title: approve ? "Eliminación aprobada" : "Solicitud rechazada",
        description: approve
          ? "El registro fue eliminado correctamente"
          : "La solicitud fue rechazada y el registro se mantiene",
      })
    } else {
      toast({ title: "Error", description: result.error, variant: "destructive" })
    }
  }

  const copyInviteLink = () => {
    const link = `${window.location.origin}/auth/sign-up`
    navigator.clipboard.writeText(link)
    setInviteLinkCopied(true)
    setTimeout(() => setInviteLinkCopied(false), 2000)
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="font-serif text-lg font-semibold">Usuarios</h3>
        <p className="text-sm text-muted-foreground">Administra los usuarios y sus permisos</p>
      </div>

      {isAdmin && (
        <div className="rounded-lg border bg-muted/30 p-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-medium">Invitar nuevo usuario</p>
              <p className="text-xs text-muted-foreground">Comparte este link para que se registren</p>
            </div>
            <Button onClick={copyInviteLink} variant="outline" size="sm">
              <LinkIcon className="mr-2 h-4 w-4" />
              {inviteLinkCopied ? "Copiado!" : "Copiar link"}
            </Button>
          </div>
        </div>
      )}

      {/* Role legend */}
      <div className="rounded-lg border bg-muted/20 p-4 text-xs text-muted-foreground space-y-1">
        <p className="font-medium text-foreground mb-2">Permisos por rol</p>
        <p><span className="font-semibold text-expense">Admin</span> — acceso completo; gestiona usuarios, configuración y todos los datos</p>
        <p><span className="font-semibold text-income">Miembro</span> — crea y edita sus propios registros; las eliminaciones requieren aprobación; puede agregar categorías</p>
        <p><span className="font-semibold text-foreground">Espectador</span> — solo lectura; no puede crear ni modificar datos</p>
      </div>

      <div className="space-y-3">
        {profiles.map((profile) => {
          const isCurrentUser = profile.id === currentUserId
          const isLoading = loading === profile.id

          return (
            <div
              key={profile.id}
              className="flex items-center justify-between rounded-lg border bg-card p-4"
            >
              <div className="flex items-center gap-3">
                <UserAvatarBadge name={profile.full_name} color={profile.avatar_color} size="lg" />
                <div>
                  <p className="font-medium">
                    {profile.full_name} {isCurrentUser && <span className="text-muted-foreground">(Vos)</span>}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Registrado el {formatDateCompactAR(profile.created_at)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {isAdmin && !isCurrentUser ? (
                  <Select
                    value={profile.role}
                    onValueChange={(value) => handleRoleChange(profile.id, value as UserRole)}
                    disabled={isLoading}
                  >
                    <SelectTrigger className="w-36">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="member">Miembro</SelectItem>
                      <SelectItem value="viewer">Espectador</SelectItem>
                    </SelectContent>
                  </Select>
                ) : (
                  <RoleBadge role={profile.role} size="md" showIcon />
                )}

                {isAdmin && !isCurrentUser && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => {
                      setUserToDelete(profile)
                      setDeleteDialogOpen(true)
                    }}
                    disabled={isLoading}
                  >
                    {isLoading ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Trash2 className="h-4 w-4 text-expense" />
                    )}
                  </Button>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {/* Pending deletion requests — visible to admins only */}
      {isAdmin && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <h4 className="text-sm font-semibold">Solicitudes de eliminación pendientes</h4>
            {pendingDeletions.length > 0 && (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-expense text-[10px] font-bold text-expense-foreground">
                {pendingDeletions.length}
              </span>
            )}
          </div>

          {pendingDeletions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No hay solicitudes pendientes</p>
          ) : (
            <div className="space-y-2">
              {pendingDeletions.map((req) => {
                const isLoading = loading === req.id
                return (
                  <div
                    key={req.id}
                    className="flex items-center justify-between rounded-lg border bg-card p-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {RESOURCE_TYPE_LABEL[req.resource_type]}: {req.resource_label}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Solicitado por{" "}
                          <span className="font-medium">{req.requester?.full_name ?? "usuario desconocido"}</span>{" "}
                          el {formatDateCompactAR(req.requested_at)}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0 ml-3">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleResolveDeletion(req.id, false)}
                        disabled={isLoading}
                        className="h-8 gap-1 text-xs"
                      >
                        {isLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                        Rechazar
                      </Button>
                      <Button
                        variant="destructive"
                        size="sm"
                        onClick={() => handleResolveDeletion(req.id, true)}
                        disabled={isLoading}
                        className="h-8 gap-1 text-xs"
                      >
                        {isLoading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                        Aprobar
                      </Button>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </div>
      )}

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Eliminar usuario</AlertDialogTitle>
            <AlertDialogDescription>
              Estas seguro que queres eliminar a <strong>{userToDelete?.full_name}</strong>? Esta accion no se
              puede deshacer y se eliminaran todos sus datos.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleDeleteUser} className="bg-expense text-expense-foreground">
              Eliminar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
