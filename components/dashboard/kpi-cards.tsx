import type React from "react"
import { Card, CardContent } from "@/components/ui/card"
import { TrendingUp, TrendingDown, Wallet, PiggyBank, ArrowUpRight, ArrowDownRight } from "lucide-react"
import { cn } from "@/lib/utils"

interface KPICardProps {
  title: string
  value: string
  subtitle?: string
  change?: number
  changeLabel?: string
  icon: React.ReactNode
  variant?: "default" | "income" | "expense"
  valueVariant?: "default" | "income" | "expense"
  subtitleVariant?: "default" | "income" | "expense"
}

function KPICard({
  title,
  value,
  subtitle,
  change,
  changeLabel,
  icon,
  variant = "default",
  valueVariant,
  subtitleVariant,
}: KPICardProps) {
  const isPositive = change && change > 0
  const isNegative = change && change < 0
  const isExpense = variant === "expense"
  const isFavorableChange = isExpense ? isNegative : isPositive
  const isUnfavorableChange = isExpense ? isPositive : isNegative
  const resolvedValueVariant = valueVariant ?? variant
  const resolvedSubtitleVariant = subtitleVariant ?? "default"

  return (
    <Card className="border border-border">
      <CardContent className="p-4">
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <p className="text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</p>
            <p
              className={cn(
                "font-serif text-2xl font-bold tracking-tight",
                resolvedValueVariant === "income" && "text-income",
                resolvedValueVariant === "expense" && "text-expense",
              )}
            >
              {value}
            </p>
            {subtitle && (
              <p
                className={cn(
                  "text-xs",
                  resolvedSubtitleVariant === "default" && "text-muted-foreground",
                  resolvedSubtitleVariant === "income" && "text-income",
                  resolvedSubtitleVariant === "expense" && "text-expense",
                )}
              >
                {subtitle}
              </p>
            )}
          </div>
          <div
            className={cn(
              "flex h-10 w-10 items-center justify-center rounded-md",
              variant === "income" && "bg-income/10 text-income",
              variant === "expense" && "bg-expense/10 text-expense",
              variant === "default" && "bg-muted text-muted-foreground",
            )}
          >
            {icon}
          </div>
        </div>

        {change !== undefined && (
          <div className="mt-3 flex items-center gap-1 text-xs">
            {isPositive && <ArrowUpRight className={cn("h-3 w-3", isFavorableChange ? "text-income" : "text-expense")} />}
            {isNegative && <ArrowDownRight className={cn("h-3 w-3", isFavorableChange ? "text-income" : "text-expense")} />}
            <span className={cn(isFavorableChange && "text-income", isUnfavorableChange && "text-expense")}>
              {isPositive && "+"}
              {change?.toFixed(2)}%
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
    balance: number
    savingsRate: number
    incomeChange: number
    expenseChange: number
  }
}

export function KPICards({ data }: KPICardsProps) {
  const formatCurrency = (value: number) => {
    return new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <KPICard
        title="Ingresos del Mes"
        value={formatCurrency(data.totalIncome)}
        icon={<TrendingUp className="h-5 w-5" />}
        variant="income"
        change={data.incomeChange}
        changeLabel="vs mes anterior"
      />
      <KPICard
        title="Gastos del Mes"
        value={formatCurrency(data.totalExpenses)}
        icon={<TrendingDown className="h-5 w-5" />}
        variant="expense"
        change={data.expenseChange}
        changeLabel="vs mes anterior"
      />
      <KPICard
        title="Balance del mes"
        value={formatCurrency(data.balance)}
        subtitle={data.balance >= 0 ? "Superávit" : "Déficit"}
        icon={<Wallet className="h-5 w-5" />}
        variant="default"
        valueVariant={data.balance < 0 ? "expense" : "default"}
        subtitleVariant={data.balance >= 0 ? "income" : "expense"}
      />
      <KPICard
        title="Tasa de Ahorro"
        value={`${data.savingsRate.toFixed(2)}%`}
        subtitle="del ingreso total"
        icon={<PiggyBank className="h-5 w-5" />}
        variant={data.savingsRate >= 20 ? "income" : "default"}
      />
    </div>
  )
}
