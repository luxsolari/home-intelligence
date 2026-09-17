import type React from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { Wallet, CircleHelp, ArrowUpRight, ArrowDownRight } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ProjectionModel } from "@/lib/projections"
import { SaldoActualCard } from "@/components/dashboard/saldo-actual-card"
import { ProjectionCard } from "@/components/dashboard/projection-card"
import { MetricStrip } from "@/components/dashboard/metric-strip"

interface KPICardProps {
  // string, no ReactNode: los títulos son de una sola línea por contrato de diseño.
  title: string
  titleHelp?: React.ReactNode
  value: string
  subtitle?: React.ReactNode
  icon: React.ReactNode
  variant?: "default" | "income" | "expense"
  valueVariant?: "default" | "income" | "expense"
  subtitleVariant?: "default" | "income" | "expense"
}

function KPICard({
  title,
  titleHelp,
  value,
  subtitle,
  icon,
  variant = "default",
  valueVariant,
  subtitleVariant,
}: KPICardProps) {
  const resolvedValueVariant = valueVariant ?? variant
  const resolvedSubtitleVariant = subtitleVariant ?? "default"

  return (
    <Card className="border border-border h-full flex flex-col">
      <CardContent className="p-4 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 flex-1 min-w-0 overflow-hidden">
            <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <span className="leading-tight">{title}</span>
              {titleHelp && (
                <Tooltip>
                  <TooltipTrigger asChild>
                    <button type="button" aria-label="Info" className="inline-flex">
                      <CircleHelp className="h-3 w-3 text-muted-foreground/80" />
                    </button>
                  </TooltipTrigger>
                  <TooltipContent side="top" sideOffset={6} className="max-w-72 text-[11px] leading-relaxed">
                    {titleHelp}
                  </TooltipContent>
                </Tooltip>
              )}
            </div>
            <p
              className={cn(
                "privacy-sensitive whitespace-nowrap font-mono text-2xl font-bold tracking-tight tabular-nums",
                resolvedValueVariant === "income" && "text-income",
                resolvedValueVariant === "expense" && "text-expense",
              )}
            >
              {value}
            </p>
            {subtitle && (
              <div
                className={cn(
                  "text-xs",
                  resolvedSubtitleVariant === "default" && "text-muted-foreground",
                  resolvedSubtitleVariant === "income" && "text-income",
                  resolvedSubtitleVariant === "expense" && "text-expense",
                )}
              >
                {subtitle}
              </div>
            )}
          </div>
          <div
            className={cn(
              "flex h-10 w-10 shrink-0 items-center justify-center",
              variant === "income" && "bg-income/10 text-income",
              variant === "expense" && "bg-expense/10 text-expense",
              variant === "default" && "bg-muted text-muted-foreground",
            )}
          >
            {icon}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

interface KPICardsProps {
  data: {
    totalIncome: number
    totalExpenses: number
    actualExpensesForProjection: number
    projectedExpenses: number
    projectedExpenseRate: number
    currentExpenseRate: number
    projectionModel: ProjectionModel
    projectionIncludesTransfers: boolean
    projectionIncludesScheduledExpenses: boolean
    projectedIsDegenerate: boolean
    actualIsDegenerate: boolean
    projectedSavingsAmount: number
    actualSavingsAmount: number
    balance: number
    savingsRateActual: number
    savingsRateProjected: number
    incomeChange: number | null
    expenseChange: number | null
  }
  lastMonthNetARS?: number
  cumulativeBalance?: {
    balance: { ars: number; usd_oficial: number; usd_crypto: number }
    firstTransactionDate: string | null
  } | null
  prevMonthLabel?: string
  prevMonthClosingARS?: number
}

export function KPICards({ data, cumulativeBalance, prevMonthLabel = "", prevMonthClosingARS, lastMonthNetARS }: KPICardsProps) {
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  return (
    <div className="space-y-4">
      {/* Tier 1: nivel, resultado del mes, proyección */}
      <div className="grid gap-4 auto-rows-fr md:grid-cols-2 lg:grid-cols-[1.5fr_1fr_1fr]">
        <SaldoActualCard
          cumulativeBalance={cumulativeBalance ?? null}
          prevMonthLabel={prevMonthLabel}
          prevMonthClosingARS={prevMonthClosingARS}
        />
        <KPICard
          title="Balance del mes"
          titleHelp="Resultado neto del mes a la fecha: ingresos menos egresos que impactan el balance (gastos + transferencias que impactan balance)."
          value={formatCurrency(data.balance)}
          subtitle={
            <div className="space-y-2">
              <span>{data.balance >= 0 ? "Superávit" : "Déficit"}</span>
              {/* La ficha traía una sola palabra bajo la cifra. El neto del mes
                  anterior le da contra qué leerse, igual que el cierre previo
                  hace con el saldo acumulado. */}
              {lastMonthNetARS !== undefined && (
                <div className="border-t border-border/60 pt-2">
                  <p className="tri-label">Neto {prevMonthLabel || "mes anterior"}</p>
                  <div className="flex items-baseline gap-2">
                    <p className="privacy-sensitive font-mono text-sm font-semibold tabular-nums text-foreground">
                      {formatCurrency(lastMonthNetARS)}
                    </p>
                    {lastMonthNetARS !== 0 && (
                      <span
                        className={cn(
                          "privacy-sensitive font-mono text-[11px] tabular-nums",
                          data.balance >= lastMonthNetARS ? "text-income" : "text-expense",
                        )}
                      >
                        {data.balance >= lastMonthNetARS ? (
                          <ArrowUpRight className="inline h-3 w-3" />
                        ) : (
                          <ArrowDownRight className="inline h-3 w-3" />
                        )}{" "}
                        {formatCurrency(Math.abs(data.balance - lastMonthNetARS))}
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>
          }
          icon={<Wallet className="h-5 w-5" />}
          variant="default"
          valueVariant={data.balance < 0 ? "expense" : "default"}
          subtitleVariant={data.balance >= 0 ? "income" : "expense"}
        />
        <ProjectionCard
          projectionModel={data.projectionModel}
          projectionIncludesTransfers={data.projectionIncludesTransfers}
          projectionIncludesScheduledExpenses={data.projectionIncludesScheduledExpenses}
          projectedIsDegenerate={data.projectedIsDegenerate}
          actualIsDegenerate={data.actualIsDegenerate}
          savingsRateProjected={data.savingsRateProjected}
          projectedExpenseRate={data.projectedExpenseRate}
          savingsRateActual={data.savingsRateActual}
          currentExpenseRate={data.currentExpenseRate}
          projectedSavingsAmount={data.projectedSavingsAmount}
          projectedExpenses={data.projectedExpenses}
          actualSavingsAmount={data.actualSavingsAmount}
          actualExpensesForProjection={data.actualExpensesForProjection}
        />
      </div>

      {/* Tier 2: los dos componentes que alimentan el balance del mes */}
      <MetricStrip
        left={{
          label: "Ingresos",
          help: "Total de ingresos registrados en el mes actual a la fecha. La variación compara este acumulado con el total del mes anterior.",
          value: formatCurrency(data.totalIncome),
          change: data.incomeChange,
          changeLabel: "variación",
          variant: "income",
        }}
        right={{
          label: "Gastos",
          help: "Total de gastos del mes actual a la fecha (sin incluir transferencias que impactan balance). La variación se calcula contra el total comparable del mes anterior.",
          value: formatCurrency(data.totalExpenses),
          change: data.expenseChange,
          changeLabel: "variación",
          variant: "expense",
        }}
      />
    </div>
  )
}
