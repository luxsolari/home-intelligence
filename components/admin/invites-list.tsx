"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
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
import { Mail, Ban, RefreshCw, Loader2, TicketCheck } from "lucide-react"
import { regenerateInvite, revokeInvite, type InviteSummary } from "@/lib/actions/invites"
import { InviteCodePanel } from "./invite-code-panel"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/timezone-context"
import type { InviteStatus } from "@/lib/types"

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

  const outstanding = invites.filter((i) => i.status === "pending").length

  const handleRegenerate = async (invite: InviteSummary) => {
    setBusyId(invite.id)
    const result = await regenerateInvite(invite.id)
    setBusyId(null)

    if (!result.success || !result.code) {
      toast.error(result.error ?? "No se pudo regenerar la invitación")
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
      toast.error(result.error ?? "No se pudo revocar la invitación")
      return
    }

    toast.success("Invitación revocada")
    router.refresh()
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-sm font-semibold uppercase tracking-widest">
            Invitaciones
          </h2>
          <p className="text-xs text-muted-foreground">
            {outstanding === 0
              ? "No hay invitaciones pendientes"
              : `${outstanding} pendiente${outstanding === 1 ? "" : "s"}`}
          </p>
        </div>
      </div>

      {invites.length === 0 ? (
        <div className="border border-dashed p-6 text-center">
          <TicketCheck className="mx-auto mb-2 h-5 w-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground">
            Todavía no generaste ninguna invitación.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {invites.map((invite) => {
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
                      className={`border px-2 py-0.5 text-[11px] uppercase tracking-wider ${STATUS_CLASSES[invite.status]}`}
                    >
                      {STATUS_LABELS[invite.status]}
                    </span>
                    <span className="text-sm font-medium">{ROLE_LABELS[invite.role]}</span>
                  </div>

                  <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Mail className="h-3 w-3 shrink-0" aria-hidden="true" />
                    <span className="truncate">
                      {invite.email ?? "Cualquiera con el código"}
                    </span>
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
                    <Button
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
          })}
        </div>
      )}

      <Dialog open={newCode !== null} onOpenChange={(open) => !open && setNewCode(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Nuevo código</DialogTitle>
            <DialogDescription>
              La invitación anterior quedó revocada. Pasale este código en su lugar.
            </DialogDescription>
          </DialogHeader>
          {newCode ? <InviteCodePanel code={newCode} /> : null}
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
              El código deja de funcionar inmediatamente. La invitación se conserva en la lista como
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
