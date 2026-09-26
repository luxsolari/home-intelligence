import Link from "next/link"
import { ArrowRight, BarChart3, CalendarClock, CreditCard, ShieldCheck, TrendingUp } from "lucide-react"
import { Badge } from "@/components/ui/badge"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import type { Account } from "@/lib/types"
import { cn, getAccountTypeBadgeStyle } from "@/lib/utils"
import { getMilestoneProximity, type Milestone, type MilestoneKind } from "@/lib/upcoming-milestones"

interface AccountWithBalance extends Account {
  balance: number
}

interface AccountsSummaryWidgetProps {
  accounts: AccountWithBalance[]
}

export function AccountsSummaryWidget({ accounts }: AccountsSummaryWidgetProps) {
  const includedAccounts = accounts.filter((a) => a.impacts_balance && a.type !== "legacy" && a.type !== "investment")
  if (includedAccounts.length === 0) return null

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-sm font-medium">Cuentas</CardTitle>
        <Link
          href="/cuentas"
          className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          Ver todas <ArrowRight className="h-3 w-3" />
        </Link>
      </CardHeader>
      <CardContent className="space-y-2">
        {includedAccounts.slice(0, 5).map((account) => {
          const isCreditCard = account.type === "credit_card"
          const currencySymbol = account.currency === "USD" ? "US$" : "$"
          const isDebt = isCreditCard && account.balance < 0

          return (
            <div key={account.id} className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2 min-w-0">
                <span
                  className="h-2.5 w-2.5 shrink-0 rounded-full"
                  style={{ backgroundColor: account.color }}
                />
                <span className="privacy-sensitive truncate text-sm">{account.name}</span>
                {!account.is_active && (
                  <Badge variant="outline" className="hidden md:inline-flex h-4 text-[9px]">
                    Inactiva
                  </Badge>
                )}
                <Badge className={cn("hidden sm:inline-flex text-[10px] h-4 shrink-0", getAccountTypeBadgeStyle(account.type))}>
                  {account.currency}
                </Badge>
              </div>
              <span className={cn(
                "privacy-sensitive font-mono text-sm font-medium tabular-nums shrink-0",
                isDebt ? "text-destructive" : "text-foreground",
              )}>
                {account.balance < 0 ? "-" : ""}{currencySymbol}{Math.abs(account.balance).toLocaleString("es-AR", { minimumFractionDigits: 2 })}
              </span>
            </div>
          )
        })}
        {includedAccounts.length > 5 && (
          <p className="text-xs text-muted-foreground pt-1">
            +{includedAccounts.length - 5} cuentas más
          </p>
        )}
      </CardContent>
    </Card>
  )
}

interface BalanceSummaryProps {
  data: {
    year: number
    totalIncome: { ars: number; usd_oficial: number; usd_crypto: number }
    totalExpenses: { ars: number; usd_oficial: number; usd_crypto: number }
    balance: { ars: number; usd_oficial: number; usd_crypto: number }
    balanceUsed: number
  }
}

export function BalanceSummary({ data }: BalanceSummaryProps) {
  const formatCurrency = (value: number, currency: "ARS" | "USD" = "ARS") => {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  return (
    <Card className="border border-border flex flex-col">
      <CardHeader className="pb-2">
        <div className="flex items-center gap-2">
          <BarChart3 className="shrink-0 h-10 w-10 text-muted-foreground" />
          <CardTitle className="font-display text-base font-bold">Balance Anual {data.year}</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="pt-0 flex flex-col flex-1">
        <div className="space-y-4">
          {/* Progress Bar */}
          <div>
            <div className="mb-1 flex justify-between text-xs">
              <span className="text-muted-foreground">Balance Utilizado</span>
              <span className="privacy-sensitive font-medium">{data.balanceUsed.toFixed(2)}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className="h-full bg-expense transition-all"
                style={{ width: `${Math.min(data.balanceUsed, 100)}%` }}
              />
            </div>
          </div>

          {/* Summary Table */}
          <div className="space-y-2">
            <div className="grid grid-cols-4 gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <span></span>
              <span className="text-right">ARS</span>
              <span className="text-right">USD Oficial</span>
              <span className="text-right">USD Crypto</span>
            </div>

            <div className="grid grid-cols-4 items-center gap-2 border-t border-border pt-2 text-sm">
              <span className="font-medium text-income">Ingresos</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.totalIncome.ars)}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.totalIncome.usd_oficial, "USD")}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.totalIncome.usd_crypto, "USD")}</span>
            </div>

            <div className="grid grid-cols-4 items-center gap-2 text-sm">
              <span className="font-medium text-expense">Gastos</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.totalExpenses.ars)}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.totalExpenses.usd_oficial, "USD")}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">
                {formatCurrency(data.totalExpenses.usd_crypto, "USD")}
              </span>
            </div>

            <div className="grid grid-cols-4 items-center gap-2 border-t border-border pt-2 text-sm font-bold">
              <span>Balance</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.balance.ars)}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.balance.usd_oficial, "USD")}</span>
              <span className="privacy-sensitive text-right font-mono text-xs">{formatCurrency(data.balance.usd_crypto, "USD")}</span>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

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
