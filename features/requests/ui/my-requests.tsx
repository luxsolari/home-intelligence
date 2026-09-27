"use client"

import type { MyRequest } from "@/features/requests/queries"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { Clock, CheckCircle2, XCircle, FileEdit, Trash2 } from "lucide-react"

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
