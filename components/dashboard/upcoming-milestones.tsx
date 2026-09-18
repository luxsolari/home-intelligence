import Link from "next/link"
import { CalendarClock, CreditCard, ShieldCheck, TrendingUp } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { cn } from "@/lib/utils"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import { getMilestoneProximity, type Milestone, type MilestoneKind } from "@/lib/upcoming-milestones"

interface UpcomingMilestonesProps {
  milestones: Milestone[]
  /** Hoy en la zona de quien mira, resuelto en el servidor. */
  today: string
}

const KIND_ICON: Record<MilestoneKind, typeof CalendarClock> = {
  subscription: CreditCard,
  scheduled: CalendarClock,
  dual_investment: TrendingUp,
  veraz: ShieldCheck,
}

const KIND_LABEL: Record<MilestoneKind, string> = {
  subscription: "Suscripción",
  scheduled: "Programado",
  dual_investment: "Inversión",
  veraz: "Veraz",
}

function formatArs(value: number): string {
  return new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    maximumFractionDigits: 0,
  }).format(value)
}

/** Cuántos días faltan, dicho en palabras en lugar de repetir la fecha. */
function relativeLabel(date: string, today: string): string {
  const proximity = getMilestoneProximity(date, today)
  if (proximity === "overdue") return "Vencido"
  if (proximity === "today") return "Hoy"
  return formatDateOnlyCompactAR(date, { includeYear: false })
}

export function UpcomingMilestones({ milestones, today }: UpcomingMilestonesProps) {
  if (milestones.length === 0) {
    return (
      <Card className="border border-border">
        <CardContent className="p-6 text-center">
          <CalendarClock className="mx-auto mb-3 h-8 w-8 text-muted-foreground/30" />
          <p className="text-sm text-muted-foreground">No hay hitos próximos</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Las renovaciones, los movimientos programados y las liquidaciones aparecen acá.
          </p>
        </CardContent>
      </Card>
    )
  }

  return (
    <Card className="border border-border">
      <CardContent className="p-0">
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <h3 className="tri-subheading">Próximos hitos</h3>
          <span className="tri-label">{milestones.length}</span>
        </div>

        <ul className="divide-y divide-border/60">
          {milestones.map((milestone) => {
            const Icon = KIND_ICON[milestone.kind]
            const proximity = getMilestoneProximity(milestone.date, today)
            const row = (
              <div className="flex items-center gap-3 px-4 py-3">
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center border",
                    // El rojo queda para lo vencido, que es lo único acá que
                    // reclama algo de quien mira.
                    proximity === "overdue"
                      ? "border-destructive text-destructive"
                      : "border-border text-muted-foreground",
                  )}
                >
                  <Icon className="h-4 w-4" />
                </span>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{milestone.label}</p>
                  <p className="tri-label truncate">
                    {KIND_LABEL[milestone.kind]}
                    {milestone.detail ? ` · ${milestone.detail}` : ""}
                  </p>
                </div>

                <div className="shrink-0 text-right">
                  <p
                    className={cn(
                      "font-mono text-xs tabular-nums",
                      proximity === "overdue" ? "text-destructive" : "text-foreground",
                    )}
                  >
                    {relativeLabel(milestone.date, today)}
                  </p>
                  {milestone.amountArs !== undefined && (
                    <p className="privacy-sensitive font-mono text-xs tabular-nums text-muted-foreground">
                      {formatArs(milestone.amountArs)}
                    </p>
                  )}
                </div>
              </div>
            )

            return (
              <li key={milestone.id}>
                {milestone.href ? (
                  <Link href={milestone.href} className="block transition-colors hover:bg-muted/40">
                    {row}
                  </Link>
                ) : (
                  row
                )}
              </li>
            )
          })}
        </ul>
      </CardContent>
    </Card>
  )
}
