"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import { resolveEdit } from "@/lib/actions/pending-edits"
import { useToast } from "@/hooks/use-toast"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Check, X, Clock, Loader2, ChevronDown, ChevronRight } from "lucide-react"
import { formatDateCompactAR } from "@/lib/utils"
import type { PendingEditWithDetail } from "@/lib/types"

const RESOURCE_TYPE_LABEL: Record<string, string> = {
  transaction: "Transacción",
  subscription: "Suscripción",
  account: "Cuenta",
}

const FIELD_LABELS: Record<string, string> = {
  description:          "Descripción",
  amount_ars:           "Monto ARS",
  amount_usd_oficial:   "USD Oficial",
  amount_usd_crypto:    "USD Crypto",
  transaction_type:     "Tipo",
  category_id:          "Categoría",
  payment_method:       "Método de pago",
  transaction_date:     "Fecha",
  notes:                "Notas",
  service_name:         "Servicio",
  cost_usd:             "Costo USD",
  cost_ars:             "Costo ARS",
  period:               "Período",
  status:               "Estado",
  renewal_date:         "Renovación",
  is_recurring:         "Recurrente",
  is_shared:            "Compartida",
  is_tax_deductible:    "Deducible de impuestos",
  is_balance_deducting: "Impacta balance",
  name:                  "Nombre",
  type:                  "Tipo de cuenta",
  currency:              "Moneda",
  initial_balance:       "Saldo inicial",
  initial_balance_date:  "Fecha del saldo",
  impacts_balance:       "Impacta balance global",
  color:                 "Color",
  is_active:             "Activa",
}

function getChangedFields(
  original: Record<string, unknown> | null,
  proposed: Record<string, unknown>,
): Array<{ key: string; label: string; from: unknown; to: unknown }> {
  if (!original) return []
  return Object.entries(proposed)
    .filter(([key]) => key in FIELD_LABELS && proposed[key] !== original[key])
    .map(([key, to]) => ({
      key,
      label: FIELD_LABELS[key] ?? key,
      from: original[key],
      to,
    }))
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined) return "—"
  if (typeof value === "boolean") return value ? "Sí" : "No"
  return String(value)
}

interface DiffRowProps {
  editId: string
  original: Record<string, unknown> | null
  proposed: Record<string, unknown>
}

function DiffRow({ editId, original, proposed }: DiffRowProps) {
  const [open, setOpen] = useState(false)
  const changes = getChangedFields(original, proposed)

  if (changes.length === 0) return null

  return (
    <div className="mt-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
      >
        {open ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
        {changes.length} campo{changes.length !== 1 ? "s" : ""} modificado{changes.length !== 1 ? "s" : ""}
      </button>

      {open && (
        <div className="mt-2 border divide-y text-xs my-2">
          {changes.map((c) => (
            <div key={`${editId}-${c.key}`} className="grid grid-cols-3 gap-2 px-3 py-2">
              <span className="font-medium text-muted-foreground">{c.label}</span>
              <span className="break-words max-w-full line-through text-destructive/70">{formatValue(c.from)}</span>
              <span className="break-words max-w-full text-foreground font-medium">{formatValue(c.to)}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

interface PendingEditsSectionProps {
  pendingEdits: PendingEditWithDetail[]
}

export function PendingEditsSection({ pendingEdits }: PendingEditsSectionProps) {
  const router = useRouter()
  const { toast } = useToast()
  const [loading, setLoading] = useState<string | null>(null)

  const handleResolve = async (requestId: string, approve: boolean) => {
    setLoading(requestId)
    const result = await resolveEdit(requestId, approve)
    setLoading(null)
    if (result.success) {
      router.refresh()
      toast({
        title: approve ? "Edición aprobada" : "Edición rechazada",
        description: approve
          ? "Los cambios fueron aplicados correctamente"
          : "La solicitud de edición fue rechazada",
      })
    } else {
      toast({ title: "Error", description: result.error, variant: "destructive" })
    }
  }

  if (pendingEdits.length === 0) {
    return (
      <div className="border bg-muted/20 p-8 text-center">
        <Clock className="mx-auto mb-3 h-8 w-8 text-muted-foreground/30" />
        <p className="text-sm text-muted-foreground">No hay solicitudes de edición pendientes</p>
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {pendingEdits.map((req) => {
        const isLoadingThis = loading === req.id
        return (
          <div key={req.id} className="border bg-card p-4">
            <div className="flex items-start justify-between gap-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="outline" className="text-xs shrink-0">
                    {RESOURCE_TYPE_LABEL[req.resource_type] ?? req.resource_type}
                  </Badge>
                  <p className="text-sm font-medium truncate">{req.resource_label}</p>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Solicitado por{" "}
                  <span className="font-medium">{req.requester?.full_name ?? "usuario desconocido"}</span>{" "}
                  el {formatDateCompactAR(req.requested_at)}
                </p>
                <DiffRow
                  editId={req.id}
                  original={req.original_data}
                  proposed={req.proposed_data}
                />
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <Button pending={isLoadingThis}
                  variant="outline"
                  size="sm"
                  onClick={() => handleResolve(req.id, false)}
                  disabled={isLoadingThis}
                  className="h-8 gap-1 text-xs"
                >
                  {isLoadingThis ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                  Rechazar
                </Button>
                <Button pending={isLoadingThis}
                  size="sm"
                  onClick={() => handleResolve(req.id, true)}
                  disabled={isLoadingThis}
                  className="h-8 gap-1 text-xs"
                >
                  {isLoadingThis ? <Loader2 className="h-3 w-3 animate-spin" /> : <Check className="h-3 w-3" />}
                  Aprobar
                </Button>
              </div>
            </div>
          </div>
        )
      })}
    </div>
  )
}
