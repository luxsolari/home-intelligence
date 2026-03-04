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
import { Trash2, Loader2, Link as LinkIcon } from "lucide-react"
import { useRouter } from "next/navigation"
import { formatDateCompactAR } from "@/lib/utils"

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
  const [inviteLinkCopied, setInviteLinkCopied] = useState(false)

  const handleRoleChange = async (userId: string, newRole: "admin" | "member") => {
    setLoading(userId)
    const result = await updateUserRole(userId, newRole)
    setLoading(null)
    if (result.success) {
      router.refresh()
      toast({
        title: "Rol actualizado",
        description: "El rol del usuario se actualizó correctamente",
      })
    } else {
      toast({
        title: "Error al actualizar rol",
        description: result.error,
        variant: "destructive",
      })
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
      toast({
        title: "Usuario eliminado",
        description: "El usuario y todos sus datos fueron eliminados",
      })
    } else {
      toast({
        title: "Error al eliminar usuario",
        description: result.error,
        variant: "destructive",
      })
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
                    onValueChange={(value) => handleRoleChange(profile.id, value as "admin" | "member")}
                    disabled={isLoading}
                  >
                    <SelectTrigger className="w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="admin">Admin</SelectItem>
                      <SelectItem value="member">Miembro</SelectItem>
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
