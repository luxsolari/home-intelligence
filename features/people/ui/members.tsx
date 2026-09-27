"use client"

import { useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  Ban,
  Check,
  Copy,
  Eye,
  KeyRound,
  Loader2,
  Mail,
  RefreshCw,
  Search,
  Shield,
  TicketCheck,
  Trash2,
  UserPlus,
  Users,
} from "lucide-react"
import { useTimezone } from "@/components/providers/preferences"
import { Button, Label, Input } from "@/components/ui/form-basics"
import {
  RadioGroup,
  RadioGroupItem,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/selections"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"
import { RoleBadge, UserAvatarBadge } from "@/components/ui/display"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/collections"
import { createInvite, regenerateInvite, revokeInvite, type InviteSummary } from "@/features/people/auth"
import { deactivateUser, resetUserPassword, updateUserRole, type Profile } from "@/features/people/profiles"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { toast } from "@/lib/toast"
import type { InviteRole, InviteStatus, UserRole } from "@/lib/types"
import { formatDateCompactAR } from "@/lib/utils"

const EXPIRY_OPTIONS = [
  { value: "1", label: "1 día" },
  { value: "7", label: "7 días" },
  { value: "30", label: "30 días" },
]

export function InviteDialog() {
  const [open, setOpen] = useState(false)
  const [selectedRole, setSelectedRole] = useState<InviteRole>("member")
  const [email, setEmail] = useState("")
  const [expiresInDays, setExpiresInDays] = useState("7")
  const [creating, setCreating] = useState(false)
  const [code, setCode] = useState<string | null>(null)

  const resetForm = () => {
    setSelectedRole("member")
    setEmail("")
    setExpiresInDays("7")
    setCode(null)
    setCreating(false)
  }

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    // The code is shown once and never again, so clear it on close rather than
    // leaving it sitting in component state.
    if (!next) resetForm()
  }

  const handleCreate = async () => {
    setCreating(true)
    const trimmedEmail = email.trim()

    const result = await createInvite({
      role: selectedRole,
      email: trimmedEmail,
      expiresInDays: Number(expiresInDays),
    })

    setCreating(false)

    if (!result.success || !result.code) {
      toast({ title: result.error ?? "No se pudo crear la invitación", variant: "destructive" })
      return
    }

    setCode(result.code)
  }


  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button size="sm">
          <UserPlus className="mr-2 h-4 w-4" />
          Invitar usuario
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{code ? "Invitación creada" : "Invitar nuevo usuario"}</DialogTitle>
          <DialogDescription>
            {code
              ? "Pasale este código a la persona que querés invitar."
              : "Se genera un código de un solo uso. El rol queda fijado en la invitación."}
          </DialogDescription>
        </DialogHeader>

        {code ? (
          <div className="space-y-4 py-2">
            <OneTimeSecretPanel secret={code} />

            <Button variant="ghost" className="w-full" onClick={resetForm}>
              Crear otra invitación
            </Button>
          </div>
        ) : (
          <div className="space-y-4 py-2">
            <RadioGroup
              value={selectedRole}
              onValueChange={(v) => setSelectedRole(v as InviteRole)}
              className="space-y-2"
            >
              <div className="flex items-start gap-3 border p-3 cursor-pointer hover:bg-muted/30 transition-colors">
                <RadioGroupItem value="member" id="role-member" className="mt-0.5" />
                <Label htmlFor="role-member" className="cursor-pointer space-y-1">
                  <p className="font-semibold text-income">Miembro</p>
                  <p className="text-xs text-muted-foreground font-normal leading-relaxed">
                    Puede crear y editar sus propios registros. Las eliminaciones requieren aprobación del admin. Puede agregar categorías.
                  </p>
                </Label>
              </div>

              <div className="flex items-start gap-3 border p-3 cursor-pointer hover:bg-muted/30 transition-colors">
                <RadioGroupItem value="viewer" id="role-viewer" className="mt-0.5" />
                <Label htmlFor="role-viewer" className="cursor-pointer space-y-1">
                  <p className="font-semibold">Espectador</p>
                  <p className="text-xs text-muted-foreground font-normal leading-relaxed">
                    Solo lectura. No puede crear ni modificar datos.
                  </p>
                </Label>
              </div>
            </RadioGroup>

            <div className="space-y-2">
              <Label htmlFor="invite-email">Email</Label>
              <Input
                id="invite-email"
                type="email"
                placeholder="persona@email.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
              <p className="text-xs text-muted-foreground leading-relaxed">
                El código sólo sirve para esta dirección, y es con la que se va a crear la cuenta.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="invite-expiry">Vence en</Label>
              <Select value={expiresInDays} onValueChange={setExpiresInDays}>
                <SelectTrigger id="invite-expiry" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {EXPIRY_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <Button pending={creating}
              className="w-full"
              onClick={handleCreate}
              disabled={creating || email.trim().length === 0}
            >
              {creating ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Generando…
                </>
              ) : (
                "Generar invitación"
              )}
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

const STATUS_LABELS: Record<InviteStatus, string> = {
  pending: "Pendiente",
  expired: "Vencida",
  redeemed: "Usada",
  revoked: "Revocada",
}

/** Only the outstanding state gets emphasis; the rest are settled and read quietly. */
const STATUS_CLASSES: Record<InviteStatus, string> = {
  pending: "border-income/50 text-income",
  expired: "border-dashed border-muted-foreground/50 text-muted-foreground",
  redeemed: "border-border text-muted-foreground",
  revoked: "border-border text-muted-foreground line-through",
}

const ROLE_LABELS = { member: "Miembro", viewer: "Espectador" } as const

export function InvitesList({ invites }: { invites: InviteSummary[] }) {
  const router = useRouter()
  const timezone = useTimezone()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [newCode, setNewCode] = useState<string | null>(null)
  const [revokeTarget, setRevokeTarget] = useState<InviteSummary | null>(null)

  // Pending invites are the only ones that still need a decision. Everything
  // else is a record of what happened, which is what the history tab is for.
  const pending = invites.filter((i) => i.status === "pending")
  const history = invites.filter((i) => i.status !== "pending")

  const handleRegenerate = async (invite: InviteSummary) => {
    setBusyId(invite.id)
    const result = await regenerateInvite(invite.id)
    setBusyId(null)

    if (!result.success || !result.code) {
      toast({ title: result.error ?? "No se pudo regenerar la invitación", variant: "destructive" })
      return
    }

    setNewCode(result.code)
    router.refresh()
  }

  const handleRevoke = async () => {
    if (!revokeTarget) return
    const target = revokeTarget
    setRevokeTarget(null)
    setBusyId(target.id)

    const result = await revokeInvite(target.id)
    setBusyId(null)

    if (!result.success) {
      toast({ title: result.error ?? "No se pudo revocar la invitación", variant: "destructive" })
      return
    }

    toast({ title: "Invitación revocada", variant: "success" })
    router.refresh()
  }

  const renderInvite = (invite: InviteSummary) => {
    // A used invite has already become an account; a revoked one is
    // deliberately dead. Neither should offer a new code.
    const canRegenerate = invite.status === "pending" || invite.status === "expired"
    const canRevoke = invite.status === "pending"
    const busy = busyId === invite.id

    return (
      <div
        key={invite.id}
        className="flex flex-col gap-3 border p-3 sm:flex-row sm:items-center sm:justify-between"
      >
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`border px-2 py-0.5 font-mono text-[0.6rem] tracking-[0.14em] uppercase ${STATUS_CLASSES[invite.status]}`}
            >
              {STATUS_LABELS[invite.status]}
            </span>
            <span className="text-sm font-medium">{ROLE_LABELS[invite.role]}</span>
          </div>

          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{invite.email ?? "Cualquiera con el código"}</span>
          </p>

          <p className="text-xs text-muted-foreground">
            Creada {formatDateTimeInTZ(invite.created_at, timezone)} ·{" "}
            {invite.status === "redeemed"
              ? `usada ${formatDateTimeInTZ(invite.redeemed_at ?? invite.expires_at, timezone)}`
              : invite.status === "revoked"
                ? `revocada ${formatDateTimeInTZ(invite.revoked_at ?? invite.expires_at, timezone)}`
                : `vence ${formatDateTimeInTZ(invite.expires_at, timezone)}`}
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {canRegenerate ? (
            <Button pending={busy}
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => handleRegenerate(invite)}
            >
              {busy ? (
                <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" />
              ) : (
                <RefreshCw className="mr-2 h-3.5 w-3.5" />
              )}
              Regenerar
            </Button>
          ) : null}

          {canRevoke ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              aria-label="Revocar invitación"
              onClick={() => setRevokeTarget(invite)}
            >
              <Ban className="h-3.5 w-3.5" />
            </Button>
          ) : null}
        </div>
      </div>
    )
  }

  const emptyState = (message: string) => (
    <div className="border border-dashed p-6 text-center">
      <TicketCheck className="mx-auto mb-2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
      <p className="text-sm text-muted-foreground">{message}</p>
    </div>
  )

  return (
    <div className="space-y-3">
      <div>
        <h2 className="font-display text-sm font-semibold uppercase tracking-widest">
          Invitaciones
        </h2>
        <p className="text-xs text-muted-foreground">
          {pending.length === 0
            ? "No hay invitaciones pendientes"
            : `${pending.length} pendiente${pending.length === 1 ? "" : "s"}`}
        </p>
      </div>

      <Tabs defaultValue="pendientes">
        <TabsList>
          <TabsTrigger value="pendientes">Pendientes ({pending.length})</TabsTrigger>
          <TabsTrigger value="historial">Historial ({history.length})</TabsTrigger>
        </TabsList>

        <TabsContent value="pendientes" className="mt-3 space-y-2">
          {pending.length === 0
            ? emptyState("No hay invitaciones esperando respuesta.")
            : pending.map(renderInvite)}
        </TabsContent>

        <TabsContent value="historial" className="mt-3 space-y-2">
          {history.length === 0
            ? emptyState("Todavía no hay invitaciones cerradas.")
            : history.map(renderInvite)}
        </TabsContent>
      </Tabs>

      <Dialog open={newCode !== null} onOpenChange={(open) => !open && setNewCode(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nuevo código</DialogTitle>
            <DialogDescription>
              La invitación anterior quedó revocada. Pasale este código en su lugar.
            </DialogDescription>
          </DialogHeader>
          {newCode ? <OneTimeSecretPanel secret={newCode} /> : null}
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={revokeTarget !== null}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Revocar esta invitación?</AlertDialogTitle>
            <AlertDialogDescription>
              El código deja de funcionar inmediatamente. La invitación pasa al historial como
              revocada.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleRevoke}
              className="bg-expense text-expense-foreground hover:bg-expense/90"
            >
              Revocar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

/** Show an issued code or password once; callers supply complete Spanish labels. */
export function OneTimeSecretPanel({
  secret,
  copyLabel = "Copiar código",
  copiedLabel = "¡Código copiado!",
}: {
  secret: string
  copyLabel?: string
  copiedLabel?: string
}) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(secret)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      toast({ title: "No se pudo copiar. Seleccionalo y copialo a mano.", variant: "destructive" })
    }
  }

  return (
    <div className="space-y-4">
      <div className="border bg-muted/40 p-4 text-center">
        <p className="font-mono text-lg font-semibold tracking-[0.2em] break-all">{secret}</p>
      </div>

      <div className="flex items-start gap-2 border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
        <span className="leading-relaxed">
          Copialo ahora. Guardamos sólo un hash, así que no vamos a poder mostrártelo de nuevo.
        </span>
      </div>

      <Button className="w-full" onClick={handleCopy} variant={copied ? "outline" : "default"}>
        {copied ? (
          <>
            <Check className="mr-2 h-4 w-4 text-income" />
            {copiedLabel}
          </>
        ) : (
          <>
            <Copy className="mr-2 h-4 w-4" />
            {copyLabel}
          </>
        )}
      </Button>
    </div>
  )
}

interface UsersManagementProps {
  profiles: Profile[]
  currentUserId: string
  invites: InviteSummary[]
}

export function UsersManagement({ profiles, currentUserId, invites }: UsersManagementProps) {
  const router = useRouter()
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
