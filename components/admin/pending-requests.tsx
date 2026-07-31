"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { resolveDeletion } from "@/lib/actions/pending-deletions"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Check, X, Clock, Loader2 } from "lucide-react"
import { formatDateCompactAR } from "@/lib/utils"
import type { PendingDeletionWithDetail } from "@/lib/types"

const RESOURCE_TYPE_LABEL: Record<string, string> = {
  transaction: "Transacción",
  subscription: "Suscripción",
  category: "Categoría",
  account: "Cuenta",
  asset: "Activo",
  dual_investment: "Inversión dual",
}

interface PendingRequestsProps {
  pendingDeletions: PendingDeletionWithDetail[]
}

export function PendingRequests({ pendingDeletions }: PendingRequestsProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [loading, setLoading] = useState<string | null>(null)

  const handleResolve = async (requestId: string, approve: boolean) => {
    setLoading(requestId)
    const result = await resolveDeletion(requestId, approve)
    setLoading(null)
    if (result.success) {
      router.refresh()
      toast({
        title: approve ? "Solicitud aprobada" : "Solicitud rechazada",
        description: approve
          ? "La acción fue aprobada y ejecutada correctamente"
          : "La solicitud fue rechazada",
      })
    } else {
      toast({ title: "Error", description: result.error, variant: "destructive" })
    }
  }

  if (pendingDeletions.length === 0) {
    return (
      <div className="flex h-full min-h-[60vh] items-center justify-center">
        <div className="rounded-lg border bg-muted/20 p-12 text-center max-w-sm">
          <Clock className="mx-auto mb-3 h-10 w-10 text-muted-foreground/30" />
          <p className="font-medium">No hay solicitudes pendientes</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Cuando algún miembro requiera aprobación para una acción, aparecerá aquí.
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {pendingDeletions.map((req) => {
        const isLoadingThis = loading === req.id
        return (
          <div
            key={req.id}
            className="flex items-center justify-between rounded-lg border bg-card p-4 max-w-full"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-muted">
                <Clock className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="min-w-0">
                <p className="break-words text-sm font-medium">
                  {RESOURCE_TYPE_LABEL[req.resource_type]}: {req.resource_label}
                </p>
                <p className="text-xs text-muted-foreground">
                  Solicitado por{" "}
                  <span className="font-medium">{req.requester?.full_name ?? "usuario desconocido"}</span>{" "}
                  el {formatDateCompactAR(req.requested_at)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 ml-4">
              <Button
                variant="outline"
                size="sm"
                onClick={() => handleResolve(req.id, false)}
                disabled={isLoadingThis}
                className="h-8 gap-1 text-xs"
              >
                {isLoadingThis ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <X className="h-3 w-3" />
                )}
                Rechazar
              </Button>
              <Button
                variant="destructive"
                size="sm"
                onClick={() => handleResolve(req.id, true)}
                disabled={isLoadingThis}
                className="h-8 gap-1 text-xs"
              >
                {isLoadingThis ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Check className="h-3 w-3" />
                )}
                Aprobar
              </Button>
            </div>
          </div>
        )
      })}
    </div>
  )
}
