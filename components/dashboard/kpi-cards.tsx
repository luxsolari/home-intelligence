import type React from "react"
import { Card, CardContent } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { TrendingUp, TrendingDown, Wallet, PiggyBank, ArrowUpRight, ArrowDownRight, CircleHelp } from "lucide-react"
import { cn, getCategoryBadgeStyle, getMetricBadgeStyle } from "@/lib/utils"
import { SaldoActualCard } from "@/components/dashboard/saldo-actual-card"

type ProjectionModel = "prorated_current" | "actual_to_date" | "last_month"

const projectionModelLabel: Record<ProjectionModel, string> = {
  prorated_current: "Extrapolación mensual",
  actual_to_date: "Sin proyección",
  last_month: "Mes anterior",
}

interface KPICardProps {
  title: React.ReactNode
  titleHelp?: React.ReactNode
  value: string
  subtitle?: React.ReactNode
  change?: number | null
  changeLabel?: string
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
  change,
  changeLabel,
  icon,
  variant = "default",
  valueVariant,
  subtitleVariant,
}: KPICardProps) {
  const hasNumericChange = typeof change === "number"
  const isPositive = hasNumericChange && change > 0
  const isNegative = hasNumericChange && change < 0
  const isExpense = variant === "expense"
  const isFavorableChange = isExpense ? isNegative : isPositive
  const isUnfavorableChange = isExpense ? isPositive : isNegative
  const resolvedValueVariant = valueVariant ?? variant
  const resolvedSubtitleVariant = subtitleVariant ?? "default"

  return (
    <Card className="border border-border h-full flex flex-col">
      <CardContent className="p-4 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-1 flex-1 min-w-0">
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
                "privacy-sensitive whitespace-nowrap font-serif text-2xl font-bold tracking-tight",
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
              "flex h-10 w-10 shrink-0 items-center justify-center rounded-md",
              variant === "income" && "bg-income/10 text-income",
              variant === "expense" && "bg-expense/10 text-expense",
              variant === "default" && "bg-muted text-muted-foreground",
            )}
          >
            {icon}
          </div>
        </div>

        {change !== undefined && (
          <div className="mt-auto pt-3 flex items-center gap-1 text-xs">
            {isPositive && <ArrowUpRight className={cn("h-3 w-3", isFavorableChange ? "text-income" : "text-expense")} />}
            {isNegative && <ArrowDownRight className={cn("h-3 w-3", isFavorableChange ? "text-income" : "text-expense")} />}
            <span className={cn("privacy-sensitive", hasNumericChange ? isFavorableChange && "text-income" : "text-muted-foreground", hasNumericChange && isUnfavorableChange && "text-expense")}>
              {hasNumericChange ? (
                <>
                  {isPositive && "+"}
                  {change.toFixed(2)}%
                </>
              ) : (
                "N/A"
              )}
            </span>
            {changeLabel && <span className="text-muted-foreground">{changeLabel}</span>}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

interface KPICardsProps {
  data: {
    totalIncome: number
    totalExpenses: number
    projectionBaseCurrentExpenses: number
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
  cumulativeBalance?: {
    balance: { ars: number; usd_oficial: number; usd_crypto: number }
    firstTransactionDate: string | null
  } | null
  prevMonthLabel?: string
  currentMonthNetARS?: number
  prevMonthClosingARS?: number
}

export function KPICards({ data, cumulativeBalance, prevMonthLabel = "", currentMonthNetARS, prevMonthClosingARS }: KPICardsProps) {
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  return (
    <div className="grid gap-4 auto-rows-fr md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      {/* Saldo Actual */}
      <SaldoActualCard
        cumulativeBalance={cumulativeBalance ?? null}
        prevMonthLabel={prevMonthLabel}
        currentMonthNetARS={currentMonthNetARS}
        prevMonthClosingARS={prevMonthClosingARS}
      />
      <KPICard
        title={
          <>
            Balance del mes
            <br />
            (a la fecha)
          </>
        }
        titleHelp="Resultado neto del mes a la fecha: ingresos menos egresos que impactan el balance (gastos + transferencias que impactan balance)."
        value={formatCurrency(data.balance)}
        subtitle={data.balance >= 0 ? "Superávit" : "Déficit"}
        icon={<Wallet className="h-5 w-5" />}
        variant="default"
        valueVariant={data.balance < 0 ? "expense" : "default"}
        subtitleVariant={data.balance >= 0 ? "income" : "expense"}
      />
      <KPICard
          title={
            <>
              Ingresos del mes
              <br />
              (a la fecha)
            </>
          }
        titleHelp="Total de ingresos registrados en el mes actual a la fecha. La variación compara este acumulado con el total del mes anterior."
        value={formatCurrency(data.totalIncome)}
        icon={<TrendingUp className="h-5 w-5" />}
        variant="income"
        change={data.incomeChange}
        changeLabel="variación"
      />
      <KPICard
          title={
            <>
              Gastos del mes
              <br />
              (a la fecha)
            </>
          }
        titleHelp="Total de gastos del mes actual a la fecha (sin incluir transferencias que impactan balance). La variación se calcula contra el total comparable del mes anterior."
        value={formatCurrency(data.totalExpenses)}
        icon={<TrendingDown className="h-5 w-5" />}
        variant="expense"
        change={data.expenseChange}
        changeLabel="variación"
      />
      <KPICard
        title="Ahorro estimado"
        titleHelp={`Estimación de ahorro al cierre de mes: ingresos proyectados menos gastos proyectados. Para esta proyección, ${data.projectionIncludesTransfers ? "se incluyen todas las transferencias que impactan balance excepto a ahorros" : "no se incluyen transferencias"}. Cuando el ingreso proyectado es insuficiente para expresar un porcentaje con sentido, se muestra el monto en pesos en su lugar.`}
        value={
          data.projectedIsDegenerate
            ? formatCurrency(data.projectedSavingsAmount)
            : `${data.savingsRateProjected.toFixed(2)}%`
        }
        subtitle={
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Modelo</span>
              <Badge className={cn("text-[10px] font-normal max-w-[180px]", getCategoryBadgeStyle())}>
                {projectionModelLabel[data.projectionModel]}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Incluye transferencias</span>
              <Badge className={cn("text-[10px] font-normal", getMetricBadgeStyle())}>
                {data.projectionIncludesTransfers ? "Sí" : "No"}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Incluye gastos programados</span>
              <Badge className={cn("text-[10px] font-normal", getMetricBadgeStyle())}>
                {data.projectionModel === "actual_to_date"
                  ? "No aplica"
                  : data.projectionIncludesScheduledExpenses
                    ? "Sí"
                    : "No"}
              </Badge>
            </div>
            <div className={cn("inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1", getMetricBadgeStyle())}>
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground whitespace-nowrap">A la fecha</span>
              <span className="privacy-sensitive font-semibold text-foreground">
                {data.actualIsDegenerate ? formatCurrency(data.actualSavingsAmount) : `${data.savingsRateActual.toFixed(2)}%`}
              </span>
            </div>
          </div>
        }
        icon={<PiggyBank className="h-5 w-5" />}
        variant={
          data.projectedIsDegenerate
            ? data.projectedSavingsAmount > 0
              ? "income"
              : "default"
            : data.savingsRateProjected >= 20
              ? "income"
              : "default"
        }
      />
      <KPICard
        title="Gasto estimado"
        titleHelp={`Estimación de gasto al cierre de mes respecto a los ingresos proyectados. Para esta proyección, ${data.projectionIncludesTransfers ? "se incluyen todas las transferencias que impactan balance excepto a ahorros" : "no se incluyen transferencias"}. Cuando el ingreso proyectado es insuficiente para expresar un porcentaje con sentido, se muestra el monto en pesos en su lugar.`}
        value={
          data.projectedIsDegenerate
            ? formatCurrency(data.projectedExpenses)
            : `${data.projectedExpenseRate.toFixed(2)}%`
        }
        subtitle={
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Modelo</span>
              <Badge className={cn("text-[10px] font-normal max-w-[180px]", getCategoryBadgeStyle())}>
                {projectionModelLabel[data.projectionModel]}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Incluye transferencias</span>
              <Badge className={cn("text-[10px] font-normal", getMetricBadgeStyle())}>
                {data.projectionIncludesTransfers ? "Sí" : "No"}
              </Badge>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] text-muted-foreground whitespace-nowrap">Incluye gastos programados</span>
              <Badge className={cn("text-[10px] font-normal", getMetricBadgeStyle())}>
                {data.projectionModel === "actual_to_date"
                  ? "No aplica"
                  : data.projectionIncludesScheduledExpenses
                    ? "Sí"
                    : "No"}
              </Badge>
            </div>
            <div className={cn("inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1", getMetricBadgeStyle())}>
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground whitespace-nowrap">A la fecha</span>
              <span className="privacy-sensitive font-semibold text-foreground">
                {data.actualIsDegenerate
                  ? formatCurrency(data.actualExpensesForProjection)
                  : `${data.currentExpenseRate.toFixed(2)}%`}
              </span>
            </div>
          </div>
        }
        icon={<TrendingDown className="h-5 w-5" />}
        variant="expense"
      />
    </div>
  )
}
