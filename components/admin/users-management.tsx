"use client"

import { useState, useMemo } from "react"
import { useRouter } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { UserAvatarBadge } from "@/components/ui/user-avatar-badge"
import { RoleBadge } from "@/components/ui/role-badge"
import { updateUserRole, deactivateUser, resetUserPassword, type Profile } from "@/lib/actions/profiles"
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
import { Trash2, Loader2, Shield, Eye, Users, Search, KeyRound } from "lucide-react"
import { InviteDialog } from "./invite-dialog"
import { InvitesList } from "./invites-list"
import { OneTimeSecretPanel } from "./one-time-secret-panel"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { formatDateCompactAR } from "@/lib/utils"
import type { UserRole } from "@/lib/types"
import type { InviteSummary } from "@/lib/actions/invites"

interface UsersManagementProps {
  profiles: Profile[]
  currentUserId: string
  invites: InviteSummary[]
}

export function UsersManagement({ profiles, currentUserId, invites }: UsersManagementProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [loading, setLoading] = useState<string | null>(null)
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false)
  const [userToDelete, setUserToDelete] = useState<Profile | null>(null)
  const [resetTarget, setResetTarget] = useState<Profile | null>(null)
  const [newPassword, setNewPassword] = useState<string | null>(null)
  const [search, setSearch] = useState("")
  const [roleFilter, setRoleFilter] = useState<string>("all")

  const filtered = useMemo(() => {
    return profiles.filter((p) => {
      const matchesSearch = p.full_name.toLowerCase().includes(search.toLowerCase())
      const matchesRole = roleFilter === "all" || p.role === roleFilter
      return matchesSearch && matchesRole
    })
  }, [profiles, search, roleFilter])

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
    try {
      const result = await deactivateUser(userToDelete.id)
      setDeleteDialogOpen(false)
      setUserToDelete(null)
      if (result.success) {
        router.refresh()
        toast({
          title: "Usuario desactivado",
          description:
            "Perdió el acceso y sus datos personales se borraron. Sus registros quedan en el historial. Su dirección de email no se puede volver a usar.",
        })
      } else {
        toast({ title: "Error al desactivar usuario", description: result.error, variant: "destructive" })
      }
    } catch {
      setDeleteDialogOpen(false)
      setUserToDelete(null)
      toast({ title: "Error al desactivar usuario", description: "Error inesperado. Intentá de nuevo.", variant: "destructive" })
    } finally {
      setLoading(null)
    }
  }

  const handleResetPassword = async () => {
    if (!resetTarget) return
    const target = resetTarget
    setResetTarget(null)
    setLoading(target.id)

    const result = await resetUserPassword(target.id)
    setLoading(null)

    if (!result.success || !result.password) {
      toast({
        title: "No se pudo restablecer",
        description: result.error ?? "Intentá de nuevo.",
        variant: "destructive",
      })
      return
    }

    setNewPassword(result.password)
  }

  return (
    <div className="space-y-6">
      {/* Header row */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="tri-subheading">Miembros del equipo</h3>
          <p className="text-sm text-muted-foreground">{profiles.length} usuario{profiles.length !== 1 ? "s" : ""} registrado{profiles.length !== 1 ? "s" : ""}</p>
        </div>
        <InviteDialog />
      </div>

      {/* Role legend */}
      <div className="border bg-muted/20 p-4 space-y-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-3">Permisos por rol</p>
        <div className="grid gap-2 sm:grid-cols-3">
          <div className="flex items-start gap-2">
            <Shield className="mt-0.5 h-3.5 w-3.5 shrink-0 text-expense" />
            <div>
              <p className="text-xs font-semibold text-expense">Admin</p>
              <p className="text-xs text-muted-foreground">Acceso completo; gestiona usuarios y toda la configuración</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Users className="mt-0.5 h-3.5 w-3.5 shrink-0 text-income" />
            <div>
              <p className="text-xs font-semibold text-income">Miembro</p>
              <p className="text-xs text-muted-foreground">Crea y edita sus propios registros; eliminaciones requieren aprobación</p>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            <div>
              <p className="text-xs font-semibold">Espectador</p>
              <p className="text-xs text-muted-foreground">Solo lectura; no puede crear ni modificar datos</p>
            </div>
          </div>
        </div>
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
      <div className="space-y-2">
        {filtered.length === 0 ? (
          <p className="text-center text-sm text-muted-foreground py-6">No hay usuarios que coincidan con la búsqueda.</p>
        ) : (
          filtered.map((profile) => {
            const isCurrentUser = profile.id === currentUserId
            const isLoading = loading === profile.id

            return (
              <div
                key={profile.id}
                className="flex items-center justify-between border bg-card p-4"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <UserAvatarBadge
                    name={profile.full_name}
                    color={profile.avatar_color}
                    avatarUrl={profile.avatar_url}
                    size="lg"
                  />
                  <div className="min-w-0">
                    <p className="truncate font-medium">
                      {profile.full_name}{" "}
                      {isCurrentUser && <span className="text-muted-foreground font-normal">(Vos)</span>}
                    </p>
                    <p className="truncate max-w-[200px] font-mono text-xs text-muted-foreground">
                      Registrado el {formatDateCompactAR(profile.created_at)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3 shrink-0 ml-4">
                  {!isCurrentUser ? (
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
                    <div className="whitespace-nowrap">
                      <RoleBadge role={profile.role} size="md" showIcon />
                    </div>
                  )}

                  {!isCurrentUser && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Restablecer la contraseña de ${profile.full_name}`}
                      onClick={() => setResetTarget(profile)}
                      disabled={isLoading}
                    >
                      <KeyRound className="h-4 w-4" />
                    </Button>
                  )}

                  {!isCurrentUser && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Desactivar a ${profile.full_name}`}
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
          })
        )}
      </div>

      <AlertDialog open={resetTarget !== null} onOpenChange={(open) => !open && setResetTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              ¿Restablecer la contraseña de {resetTarget?.full_name}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Se genera una contraseña nueva y la actual deja de servir en el momento. Te la
              mostramos una sola vez para que se la pases en persona.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={handleResetPassword}>Restablecer</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={newPassword !== null} onOpenChange={(open) => !open && setNewPassword(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Contraseña nueva</DialogTitle>
            <DialogDescription>
              Pasásela en persona. Conviene que la cambie por una suya desde Perfil apenas entre.
            </DialogDescription>
          </DialogHeader>
          {newPassword ? (
            <OneTimeSecretPanel
              secret={newPassword}
              copyLabel="Copiar contraseña"
              copiedLabel="¡Contraseña copiada!"
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <InvitesList invites={invites} />

      <AlertDialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desactivar usuario?</AlertDialogTitle>
            {/* The warning is a `block` span rather than a div: Radix renders
                AlertDialogDescription as a <p>, and a div inside it is invalid
                nesting. See TD-007 for why the email consequence is permanent. */}
            <AlertDialogDescription>
              <span className="font-semibold">{userToDelete?.full_name}</span> pierde el acceso y su
              nombre se borra del sistema. Sus transacciones, suscripciones y activos{" "}
              <span className="font-semibold">quedan en el historial</span>, atribuidos a un
              identificador anónimo, para que los totales y la auditoría sigan siendo correctos.
              <span className="mt-3 block border-l-2 border-expense pl-3">
                <span className="block font-semibold text-expense">Esto no se puede deshacer.</span>
                No hay forma de reactivar la cuenta, y su dirección de email queda ocupada para
                siempre. Si esta persona vuelve, hay que invitarla con otra dirección y entra como un
                miembro nuevo: sus registros anteriores siguen a nombre del identificador anónimo.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteUser}
              className="bg-expense text-expense-foreground hover:bg-expense/90"
            >
              Desactivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
