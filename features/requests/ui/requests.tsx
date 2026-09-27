"use client"

import { useState } from "react"
import { useRouter } from "next/navigation"
import {
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  FileEdit,
  Loader2,
  Trash2,
  X,
  XCircle,
} from "lucide-react"
import { Button } from "@/components/ui/form-basics"
import { Badge } from "@/components/ui/display"
import { resolveDeletion, resolveEdit, type MyRequest } from "@/features/requests/actions"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { toast } from "@/lib/toast"
import type { PendingDeletionWithDetail, PendingEditWithDetail } from "@/lib/types"
import { formatDateCompactAR } from "@/lib/utils"

const STATUS_CONFIG = {
  pending:  { label: "Pendiente", icon: Clock,         className: "bg-muted text-muted-foreground" },
  approved: { label: "Aprobado",  icon: CheckCircle2,  className: "bg-income/10 text-income" },
  rejected: { label: "Rechazado", icon: XCircle,       className: "bg-expense/10 text-expense" },
} as const

const RESOURCE_LABELS: Record<string, string> = {
  transaction:  "Transacción",
  subscription: "Suscripción",
  account: "Cuenta",
  asset: "Activo",
  dual_investment: "Inversión dual",
}

function RequestRow({ request }: { request: MyRequest }) {
  const status = STATUS_CONFIG[request.status]
  const StatusIcon = status.icon
  const TypeIcon = request.requestType === "edit" ? FileEdit : Trash2

  return (
    <div className="flex items-start gap-3 border-b py-3 last:border-b-0">
      <div className="mt-0.5 flex-shrink-0 text-muted-foreground">
        <TypeIcon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-muted-foreground">
            {RESOURCE_LABELS[request.resourceType] ?? request.resourceType}
          </span>
          <span className="font-medium text-sm truncate">{request.resourceLabel}</span>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
          <span>Solicitado: {formatDateOnlyCompactAR(request.requestedAt.slice(0, 10))}</span>
          {request.resolvedAt && (
            <span>
              Resuelto: {formatDateOnlyCompactAR(request.resolvedAt.slice(0, 10))}
              {request.resolverName && ` por ${request.resolverName}`}
            </span>
          )}
        </div>
      </div>
      <div className="flex-shrink-0">
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${status.className}`}>
          <StatusIcon className="h-3 w-3" />
          {status.label}
        </span>
      </div>
    </div>
  )
}

function EmptyState({ label }: { label: string }) {
  return (
    <div className="flex flex-col items-center gap-2 py-10 text-center text-muted-foreground">
      <Clock className="h-8 w-8 opacity-30" />
      <p className="text-sm">No hay {label}</p>
    </div>
  )
}

interface MyRequestsProps {
  requests: MyRequest[]
}

export function MyRequests({ requests }: MyRequestsProps) {
  const edits     = requests.filter((r) => r.requestType === "edit")
  const deletions = requests.filter((r) => r.requestType === "deletion")

  return (
    <div className="space-y-8">
      <section>
        <h2 className="mb-3 font-display text-base font-semibold">Solicitudes de edición</h2>
        {edits.length === 0
          ? <EmptyState label="solicitudes de edición" />
          : <div>{edits.map((r) => <RequestRow key={r.id} request={r} />)}</div>
        }
      </section>

      <section>
        <h2 className="mb-3 font-display text-base font-semibold">Solicitudes de eliminación</h2>
        {deletions.length === 0
          ? <EmptyState label="solicitudes de eliminación" />
          : <div>{deletions.map((r) => <RequestRow key={r.id} request={r} />)}</div>
        }
      </section>
    </div>
  )
}

const EDIT_RESOURCE_TYPE_LABEL: Record<string, string> = {
  transaction: "Transacción",
  subscription: "Suscripción",
  account: "Cuenta",
  investment_movement: "Corrección de cartera",
}

const INVESTMENT_MOVEMENT_LABEL: Record<string, string> = {
  opening: "Efectivo inicial", conversion: "Conversión", buy: "Compra", sell: "Venta",
  swap: "Swap", move: "Movimiento entre carteras", valuation: "Revaluación",
  expense: "Gasto", income: "Ingreso", dual_lock: "Bloqueo dual", dual_settle: "Liquidación dual",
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
            <div key={`${editId}-${c.key}`} className="grid gap-2 px-3 py-2 sm:grid-cols-3">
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

function InvestmentCorrectionSummary({ original, proposed }: { original: Record<string, unknown> | null; proposed: Record<string, unknown> }) {
  const movement = proposed.movement as Record<string, unknown> | undefined
  const positions = Array.isArray(proposed.positions) ? proposed.positions as Array<Record<string, unknown>> : []
  const linked = Array.isArray(proposed.linkedMovements) ? proposed.linkedMovements as Array<Record<string, unknown>> : []
  const originalMovement = original?.movement as Record<string, unknown> | undefined
  const originalPositions = Array.isArray(original?.positions) ? original.positions as Array<Record<string, unknown>> : []
  const originalLinked = Array.isArray(original?.linkedMovements) ? original.linkedMovements as Array<Record<string, unknown>> : []
  const showChange = (label: string, before: unknown, after: unknown) => (
    <p key={label}>{label}: {String(before ?? "—")} → <span className="font-medium text-foreground">{String(after ?? "—")}</span></p>
  )
  return (
    <div className="mt-2 space-y-1 text-xs text-muted-foreground">
      <p className="font-medium text-foreground">{proposed.action === "delete" ? "Eliminar operación" : "Editar operación"}</p>
      {proposed.action === "delete" && originalMovement && (
        <p>Registro: {String(originalMovement.movement_date ?? "—")} · ARS {String(originalMovement.amount_ars ?? "—")} · USD {String(originalMovement.amount_usd ?? "—")} · {String(originalMovement.notes ?? "Sin notas")}</p>
      )}
      {proposed.action === "edit" && movement && (
        <div className="space-y-0.5">
          {showChange("Fecha", originalMovement?.movement_date, movement.date)}
          {showChange("Efectivo ARS", originalMovement?.amount_ars, movement.amountArs)}
          {showChange("Efectivo USD", originalMovement?.amount_usd, movement.amountUsd)}
          {showChange("Cantidad", originalMovement?.quantity_delta, movement.quantityDelta)}
          {showChange("Notas", originalMovement?.notes, movement.notes)}
        </div>
      )}
      {linked.length > 0 && (
        <div className="space-y-2 border-t pt-2">
          <p className="font-medium text-foreground">Operaciones posteriores revisadas ({linked.length})</p>
          {linked.map((item) => {
            const beforeRecord = originalLinked.find((entry) => (entry.movement as Record<string, unknown> | undefined)?.id === item.id)
            const before = beforeRecord?.movement as Record<string, unknown> | undefined
            const beforeContract = beforeRecord?.contract as Record<string, unknown> | undefined
            return (
              <div key={String(item.id)} className="border p-2">
                <p className="font-medium text-foreground">{INVESTMENT_MOVEMENT_LABEL[String(before?.type)] ?? "Movimiento"} · {String(before?.movement_date ?? "—")}</p>
                {showChange("Efectivo ARS", before?.amount_ars, item.amountArs)}
                {showChange("Efectivo USD", before?.amount_usd, item.amountUsd)}
                {showChange("Cantidad", before?.quantity_delta, item.quantityDelta)}
                {showChange("Cantidad recibida", before?.counter_quantity_delta, item.counterQuantityDelta)}
                {showChange("Costo retirado ARS", before?.cost_basis_removed_ars, item.costBasisRemovedArs)}
                {showChange("Costo retirado USD", before?.cost_basis_removed_usd, item.costBasisRemovedUsd)}
                {beforeContract && showChange("Costo del principal ARS", beforeContract.principal_cost_basis_ars, item.principalCostBasisArs)}
                {beforeContract && showChange("Costo del principal USD", beforeContract.principal_cost_basis_usd, item.principalCostBasisUsd)}
              </div>
            )
          })}
        </div>
      )}
      {positions.map((position) => {
        const before = originalPositions.find((item) => item.id === position.id)
        return (
          <div key={String(position.id)} className="border-t pt-2">
            <p className="font-medium text-foreground">{String(before?.name ?? `Posición ${String(position.id).slice(0, 8)}…`)}</p>
            {showChange("Cantidad actual", before?.quantity, position.quantity)}
            {showChange("Costo base ARS", before?.cost_basis_ars, position.costBasisArs)}
            {showChange("Costo base USD", before?.cost_basis_usd, position.costBasisUsd)}
            {showChange("Precio ARS", before?.current_unit_price_ars, position.currentUnitPriceArs)}
            {showChange("Precio USD", before?.current_unit_price_usd, position.currentUnitPriceUsd)}
            {showChange("Estado", before?.status, position.status)}
          </div>
        )
      })}
    </div>
  )
}

interface PendingEditsSectionProps {
  pendingEdits: PendingEditWithDetail[]
}

export function PendingEditsSection({ pendingEdits }: PendingEditsSectionProps) {
  const router = useRouter()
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
            <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="outline" className="text-xs shrink-0">
                    {EDIT_RESOURCE_TYPE_LABEL[req.resource_type] ?? req.resource_type}
                  </Badge>
                  <p className="text-sm font-medium truncate">{req.resource_label}</p>
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Solicitado por{" "}
                  <span className="font-medium">{req.requester?.full_name ?? "usuario desconocido"}</span>{" "}
                  el {formatDateCompactAR(req.requested_at)}
                </p>
                {req.resource_type === "investment_movement"
                  ? <InvestmentCorrectionSummary original={req.original_data} proposed={req.proposed_data} />
                  : <DiffRow editId={req.id} original={req.original_data} proposed={req.proposed_data} />}
              </div>

              <div className="flex w-full items-center gap-2 sm:w-auto sm:shrink-0">
                <Button pending={isLoadingThis}
                  variant="outline"
                  size="sm"
                  onClick={() => handleResolve(req.id, false)}
                  disabled={isLoadingThis}
                  className="h-8 flex-1 gap-1 text-xs sm:flex-none"
                >
                  {isLoadingThis ? <Loader2 className="h-3 w-3 animate-spin" /> : <X className="h-3 w-3" />}
                  Rechazar
                </Button>
                <Button pending={isLoadingThis}
                  size="sm"
                  onClick={() => handleResolve(req.id, true)}
                  disabled={isLoadingThis}
                  className="h-8 flex-1 gap-1 text-xs sm:flex-none"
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

const DELETE_RESOURCE_TYPE_LABEL: Record<string, string> = {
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
      <div className="border bg-muted/20 p-8 text-center">
        <Clock className="mx-auto mb-3 h-8 w-8 text-muted-foreground/30" />
        <p className="font-medium">No hay solicitudes pendientes</p>
        <p className="mt-1 text-sm text-muted-foreground">
          Cuando algún miembro requiera aprobación para una acción, aparecerá aquí.
        </p>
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
            className="flex items-center justify-between border bg-card p-4 max-w-full"
          >
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center bg-muted">
                <Clock className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="min-w-0">
                <p className="break-words text-sm font-medium">
                  {DELETE_RESOURCE_TYPE_LABEL[req.resource_type]}: {req.resource_label}
                </p>
                <p className="text-xs text-muted-foreground">
                  Solicitado por{" "}
                  <span className="font-medium">{req.requester?.full_name ?? "usuario desconocido"}</span>{" "}
                  el {formatDateCompactAR(req.requested_at)}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 ml-4">
              <Button pending={isLoadingThis}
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
              <Button pending={isLoadingThis}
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
