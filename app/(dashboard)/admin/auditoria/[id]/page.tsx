import Link from "next/link"
import { notFound } from "next/navigation"
import { Badge } from "@/components/ui/display"
import { Button } from "@/components/ui/form-basics"
import {
  AUDIT_RESOURCES, auditActionLabel, auditActorLabel, auditFieldLabel, auditOutcomeLabel, auditReferenceLabel,
} from "@/features/audit/presentation"
import { AUDIT_PAGE_SIZE, AUDIT_PATH, AUDIT_UUID, getAuditAvailability, getAuditDetail, getAuditReferenceNames, getAuditTimezone } from "@/features/audit/queries"
import { formatDateTimeInTZ } from "@/lib/date-utils"

export default async function AuditDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ desde?: string | string[] }>
}) {
  const [{ id }, query, availability] = await Promise.all([params, searchParams, getAuditAvailability()])
  if (!AUDIT_UUID.test(id) || availability.status === "hidden") notFound()
  const unavailable = <p role="alert" className="text-sm text-destructive">No pudimos cargar el detalle de auditoría.</p>
  if (availability.status === "unavailable") return unavailable
  const after = typeof query.desde === "string" && /^\d{1,10}$/.test(query.desde) ? Number(query.desde) : 0
  if (after > 2147483647) notFound()
  const [{ detail, failed }, timezone] = await Promise.all([
    getAuditDetail(availability.client, id, after),
    getAuditTimezone(),
  ])
  if (failed) return unavailable
  if (!detail) notFound()

  const { event, effects } = detail
  const referenceNames = await getAuditReferenceNames(availability.client, effects.slice(0, AUDIT_PAGE_SIZE))
  const last = effects.length > AUDIT_PAGE_SIZE ? effects[AUDIT_PAGE_SIZE - 1] : null
  const outcomeLabel = auditOutcomeLabel(event)

  return (
    <section className="space-y-6">
      <Button asChild variant="outline">
        <Link href={AUDIT_PATH}>Volver a Auditoría</Link>
      </Button>
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">{auditActionLabel(event.action)}</h2>
        <time className="text-sm text-muted-foreground" dateTime={event.occurred_at}>
          {formatDateTimeInTZ(event.occurred_at, timezone)}
        </time>
        {outcomeLabel && <div><Badge variant="outline">{outcomeLabel}</Badge></div>}
      </div>

      <dl className="grid gap-3 rounded-lg border p-4 text-sm sm:grid-cols-2">
        <div className="min-w-0">
          <dt className="font-medium">Usuario</dt>
          <dd className="break-words">{auditActorLabel(event)}</dd>
          {event.actor_id && (
            <dd className="break-all font-mono text-xs text-muted-foreground">
              <Link className="underline" href={`${AUDIT_PATH}?usuario=${event.actor_id}`}>{event.actor_id}</Link>
            </dd>
          )}
        </div>
        <div className="min-w-0">
          <dt className="font-medium">{AUDIT_RESOURCES[event.resource] ?? "Registro"}</dt>
          <dd className="break-all font-mono text-xs text-muted-foreground">
            <Link className="underline" href={`${AUDIT_PATH}?registro=${event.record_id}`}>{event.record_id}</Link>
          </dd>
        </div>
        {event.requester_id && (
          <div className="min-w-0">
            <dt className="font-medium">Solicitante</dt>
            <dd className="break-words">{event.requester_name ?? event.requester_id}</dd>
          </div>
        )}
        {event.request_id && (
          <div className="min-w-0">
            <dt className="font-medium">Referencia de la solicitud</dt>
            <dd className="break-all font-mono text-xs text-muted-foreground">{event.request_id}</dd>
          </div>
        )}
      </dl>

      <div className="space-y-3">
        <h3 className="font-semibold">Cambios guardados</h3>
        {effects.length === 0 && <p className="text-sm text-muted-foreground">Esta entrada no tiene cambios de registros para mostrar.</p>}
        {effects.slice(0, AUDIT_PAGE_SIZE).map((effect) => {
          const fields = [...new Set([
            ...Object.keys(effect.before_values ?? {}),
            ...Object.keys(effect.after_values ?? {}),
            ...effect.changed_fields,
          ])]
          return (
            <article key={effect.ordinal} className="space-y-3 rounded-lg border p-3 sm:p-4">
              <div className="space-y-1">
                <h4 className="text-sm font-medium">{AUDIT_RESOURCES[effect.resource] ?? "Registro"}</h4>
                <Link className="break-all font-mono text-xs text-muted-foreground underline" href={`${AUDIT_PATH}?registro=${effect.record_id}`}>
                  {effect.record_id}
                </Link>
                {effect.resource === "account" && effect.operation !== "delete" && (
                  <Link className="ml-2 text-xs underline" href={`/cuentas/${effect.record_id}`}>Consultar cuenta</Link>
                )}
              </div>
              {fields.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-64 table-fixed text-left text-sm">
                    <thead className="text-muted-foreground">
                      <tr><th scope="col">Campo</th><th scope="col">Antes</th><th scope="col">Después</th></tr>
                    </thead>
                    <tbody className="divide-y">
                      {fields.map((field) => (
                        <tr key={field}>
                          <th scope="row" className="break-words py-2 pr-2 font-medium">{auditFieldLabel(field)}</th>
                          {effect.before_values?.[field] === undefined && effect.after_values?.[field] === undefined ? (
                            <td colSpan={2} className="py-2 text-muted-foreground">Modificado</td>
                          ) : (
                            <>
                              <td className="break-words py-2 pr-2">{auditReferenceLabel(effect.resource, field, effect.before_values?.[field], timezone, referenceNames)}</td>
                              <td className="break-words py-2">{auditReferenceLabel(effect.resource, field, effect.after_values?.[field], timezone, referenceNames)}</td>
                            </>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>
          )
        })}
      </div>
      {(after > 0 || last) && (
        <nav aria-label="Páginas de cambios" className="flex flex-wrap gap-2">
          {after > 0 && <Button asChild variant="outline"><Link href={`${AUDIT_PATH}/${id}`}>Primeros cambios</Link></Button>}
          {last && <Button asChild variant="outline"><Link href={`${AUDIT_PATH}/${id}?desde=${last.ordinal}`}>Más cambios</Link></Button>}
        </nav>
      )}
    </section>
  )
}
