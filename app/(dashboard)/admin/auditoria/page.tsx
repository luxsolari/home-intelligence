import Link from "next/link"
import { notFound } from "next/navigation"
import { ChevronRight } from "lucide-react"
import { Badge } from "@/components/ui/display"
import { Button, Input } from "@/components/ui/form-basics"
import {
  AUDIT_ACTIONS, AUDIT_RESOURCES, auditActionLabel, auditActorLabel, auditOutcomeLabel,
} from "@/features/audit/presentation"
import { AUDIT_PAGE_SIZE, AUDIT_PATH, AUDIT_UUID, getAuditAvailability, getAuditTimeline, getAuditTimezone } from "@/features/audit/queries"
import { addDaysToDateOnly, combineDateOnlyAndTimeToISOString, formatDateTimeInTZ, getDateOnlyInTZ } from "@/lib/date-utils"

const SELECT_CLASS = "w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
const CURSOR_DATE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})$/
const FILTER_KEYS = ["desde", "hasta", "usuario", "accion", "recurso", "registro"] as const

export default async function AuditoriaPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const availability = await getAuditAvailability()
  if (availability.status === "hidden") notFound()
  if (availability.status === "unavailable") {
    return <p role="alert" className="text-sm text-destructive">No pudimos cargar la auditoría. Actualizá la página para reintentar.</p>
  }
  const { coverage, client } = availability
  const [query, timezone] = await Promise.all([searchParams, getAuditTimezone()])
  const read = (key: string) => typeof query[key] === "string" ? query[key].trim().slice(0, 128) : ""
  const from = read("desde")
  const until = read("hasta")
  const actor = read("usuario")
  const action = read("accion")
  const resource = read("recurso")
  const record = read("registro")
  const before = read("antes")
  const beforeId = read("evento")
  const untilNextDay = until ? addDaysToDateOnly(until, 1) : null
  const start = from ? combineDateOnlyAndTimeToISOString(from, "00:00", timezone) : null
  const end = untilNextDay ? combineDateOnlyAndTimeToISOString(untilNextDay, "00:00", timezone) : null
  const invalid = Boolean(
    (from && !start) || (until && !end) || (start && end && start >= end)
    || (actor && actor !== "sin-atribucion" && !AUDIT_UUID.test(actor))
    || (record && !AUDIT_UUID.test(record))
    || (action && !AUDIT_ACTIONS.includes(action))
    || (resource && !Object.hasOwn(AUDIT_RESOURCES, resource))
    || ((before || beforeId) && (!CURSOR_DATE.test(before) || !Number.isFinite(Date.parse(before)) || !AUDIT_UUID.test(beforeId)))
  )

  const [events, { data: profiles }] = await Promise.all([
    invalid ? Promise.resolve([]) : getAuditTimeline(client, {
      p_from: start ?? undefined, p_until: end ?? undefined,
      p_actor: actor && actor !== "sin-atribucion" ? actor : undefined,
      p_unattributed: actor === "sin-atribucion",
      p_action: action || undefined, p_resource: resource || undefined,
      p_record: record || undefined, p_before_at: before || undefined, p_before_id: beforeId || undefined,
    }),
    client.from("profiles").select("id,full_name,deleted_at").eq("is_system", false).order("full_name").limit(100),
  ])

  const filters = new URLSearchParams()
  for (const key of FILTER_KEYS) {
    const value = read(key)
    if (value) filters.set(key, value)
  }
  const latestHref = filters.size ? `${AUDIT_PATH}?${filters}` : AUDIT_PATH
  const last = events && events.length > AUDIT_PAGE_SIZE ? events[AUDIT_PAGE_SIZE - 1] : null
  if (last) {
    filters.set("antes", last.occurred_at)
    filters.set("evento", last.id)
  }
  const visibleSince = getDateOnlyInTZ(new Date(coverage.visible_since), timezone)
  const visibleStartLabel = formatDateTimeInTZ(coverage.visible_since, timezone)

  return (
    <section className="space-y-6">
      <div className="space-y-1">
        <h2 className="text-xl font-semibold">Auditoría</h2>
        <p className="text-sm text-muted-foreground">
          Consultá los cambios guardados en el hogar. Hay registros disponibles desde {visibleStartLabel}.
        </p>
        {coverage.last_pause_at && (
          <p className="text-sm text-muted-foreground" role="status">
            {coverage.capture_active ? "El registro tuvo una interrupción. Última pausa: " : "El registro está pausado desde "}
            {formatDateTimeInTZ(coverage.last_pause_at, timezone)}.
          </p>
        )}
      </div>

      <form action={AUDIT_PATH} className="grid items-end gap-3 border bg-card p-4 sm:grid-cols-2 xl:grid-cols-3">
        <h3 className="tri-subheading sm:col-span-2 xl:col-span-3">01 — Buscar cambios</h3>
        <div className="space-y-1 text-sm">
          <label htmlFor="audit-from">Desde</label>
          <Input id="audit-from" type="date" name="desde" min={visibleSince} defaultValue={from} />
        </div>
        <div className="space-y-1 text-sm">
          <label htmlFor="audit-until">Hasta</label>
          <Input id="audit-until" type="date" name="hasta" min={visibleSince} defaultValue={until} />
        </div>
        <div className="space-y-1 text-sm">
          <label htmlFor="audit-actor">Usuario</label>
          <select id="audit-actor" name="usuario" className={SELECT_CLASS} defaultValue={actor}>
            <option value="">Todos</option>
            <option value="sin-atribucion">Sin atribución</option>
            {(profiles ?? []).map((profile) => (
              <option key={profile.id} value={profile.id}>
                {(!profile.deleted_at && profile.full_name) || `Miembro · ${profile.id.slice(0, 8)}`}
              </option>
            ))}
            {AUDIT_UUID.test(actor) && !profiles?.some((profile) => profile.id === actor) && (
              <option value={actor}>{actor}</option>
            )}
          </select>
        </div>
        <div className="space-y-1 text-sm">
          <label htmlFor="audit-resource">Recurso</label>
          <select id="audit-resource" name="recurso" className={SELECT_CLASS} defaultValue={resource}>
            <option value="">Todos</option>
            {Object.entries(AUDIT_RESOURCES).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </div>
        <div className="space-y-1 text-sm">
          <label htmlFor="audit-action">Acción</label>
          <select id="audit-action" name="accion" className={SELECT_CLASS} defaultValue={action}>
            <option value="">Todas</option>
            {AUDIT_ACTIONS.map((key) => <option key={key} value={key}>{auditActionLabel(key)}</option>)}
          </select>
        </div>
        <div className="space-y-1 text-sm">
          <label htmlFor="audit-record">ID exacto del registro</label>
          <Input id="audit-record" name="registro" maxLength={36} defaultValue={record} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit">Filtrar</Button>
          <Button asChild variant="ghost"><Link href={AUDIT_PATH}>Limpiar</Link></Button>
        </div>
      </form>

      <h3 className="tri-section-heading">02 — Resultados</h3>
      {invalid ? (
        <p role="alert" className="text-sm text-destructive">Revisá las fechas, los filtros y el ID del registro.</p>
      ) : !events ? (
        <p role="alert" className="text-sm text-destructive">No pudimos cargar los cambios. Actualizá la página para reintentar.</p>
      ) : events.length === 0 ? (
        <p className="text-sm text-muted-foreground">No hay cambios para mostrar con estos filtros.</p>
      ) : (
        <ul className="divide-y divide-border border bg-card">
          {events.slice(0, AUDIT_PAGE_SIZE).map((event) => (
            <li key={event.id}>
              <Link
                href={`${AUDIT_PATH}/${event.id}`}
                className="grid gap-3 p-4 hover:bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto_auto] sm:items-center"
              >
                <span className="min-w-0 space-y-2">
                  <span className="block font-medium">{auditActionLabel(event.action)}</span>
                  <span className="flex flex-wrap gap-2">
                    <Badge variant="outline">{AUDIT_RESOURCES[event.resource] ?? "Registro"}</Badge>
                    {auditOutcomeLabel(event) && <Badge variant="outline">{auditOutcomeLabel(event)}</Badge>}
                  </span>
                </span>
                <span className="min-w-0">
                  <span className="tri-label block">Usuario</span>
                  <span className="break-words text-sm">{auditActorLabel(event)}</span>
                </span>
                <span className="min-w-0">
                  <span className="tri-label block">Fecha</span>
                  <time dateTime={event.occurred_at} className="text-sm tabular-nums text-muted-foreground">
                    {formatDateTimeInTZ(event.occurred_at, timezone)}
                  </time>
                </span>
                <ChevronRight aria-hidden="true" className="hidden size-4 text-muted-foreground sm:block" />
              </Link>
            </li>
          ))}
        </ul>
      )}

      {(before || last) && (
        <nav aria-label="Páginas de auditoría" className="flex flex-wrap gap-2">
          {before && <Button asChild variant="outline"><Link href={latestHref}>Cambios recientes</Link></Button>}
          {last && <Button asChild variant="outline"><Link href={`${AUDIT_PATH}?${filters}`}>Cambios anteriores</Link></Button>}
        </nav>
      )}
    </section>
  )
}
