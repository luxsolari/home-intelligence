"use client"

import { useState } from "react"
import { Landmark, CircleHelp, ArrowRight } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"

type SaldoMode = "all" | "prev_month"

interface BalanceData {
  balance: { ars: number; usd_oficial: number; usd_crypto: number }
  firstTransactionDate: string | null
}

interface SaldoActualCardProps {
  cumulativeBalance: BalanceData | null
  cumulativeBalancePrevMonth: BalanceData | null
  prevMonthLabel: string
  currentMonthNetARS?: number
  prevMonthClosingARS?: number
}

export function SaldoActualCard({ cumulativeBalance, cumulativeBalancePrevMonth, prevMonthLabel, currentMonthNetARS, prevMonthClosingARS }: SaldoActualCardProps) {
  const [mode, setMode] = useState<SaldoMode>("prev_month")

  const activeData = mode === "all" ? cumulativeBalance : cumulativeBalancePrevMonth
  const ars = activeData?.balance.ars ?? 0
  const valueVariant = ars < 0 ? "expense" : ars > 0 ? "income" : "default"

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)

  const formatUSD = (value: number) =>
    new Intl.NumberFormat("es-AR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)

  const tooltipText =
    mode === "all"
      ? "Saldo acumulado desde el primer registro: suma de todos los ingresos menos egresos y transferencias que impactan balance, en todos los meses hasta hoy."
      : `Saldo acumulado hasta hoy. El desglose muestra cómo se llegó a este total desde el cierre de ${prevMonthLabel}.`

  const footerText =
    mode === "all"
      ? cumulativeBalance?.firstTransactionDate
        ? `desde ${formatDateOnlyCompactAR(cumulativeBalance.firstTransactionDate)}`
        : "sin registros"
      : `desde cierre ${prevMonthLabel}`

  const showBreakdown = mode === "prev_month" && currentMonthNetARS !== undefined && prevMonthClosingARS !== undefined

  return (
    <Card className="border border-border flex flex-col">
      <CardContent className="p-4 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <span className="leading-tight">Saldo Actual</span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" aria-label="Info" className="inline-flex">
                    <CircleHelp className="h-3 w-3 text-muted-foreground/80" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6} className="max-w-72 text-[11px] leading-relaxed">
                  {tooltipText}
                </TooltipContent>
              </Tooltip>
            </div>

            {/* Selector de modo */}
            <div className="flex gap-1">
              <button
                type="button"
                onClick={() => setMode("all")}
                className={cn(
                  "rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors",
                  mode === "all"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Desde inicio
              </button>
              <button
                type="button"
                onClick={() => setMode("prev_month")}
                className={cn(
                  "rounded px-1.5 py-0.5 text-[10px] font-medium transition-colors",
                  mode === "prev_month"
                    ? "bg-foreground text-background"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                Mes Previo
              </button>
            </div>

            <p
              className={cn(
                "privacy-sensitive whitespace-nowrap font-serif text-2xl font-bold tracking-tight",
                valueVariant === "income" && "text-income",
                valueVariant === "expense" && "text-expense",
              )}
            >
              {activeData ? formatCurrency(activeData.balance.ars) : "—"}
            </p>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">USD Of.</span>
                <span className="privacy-sensitive font-mono">
                  {activeData ? formatUSD(activeData.balance.usd_oficial) : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">USD Crypto</span>
                <span className="privacy-sensitive font-mono">
                  {activeData ? formatUSD(activeData.balance.usd_crypto) : "—"}
                </span>
              </div>

              {/* Desglose: cierre mes previo -> delta mes en curso (solo en modo Mes Previo) */}
              {showBreakdown && (
                <div className="mt-1.5 rounded-md border border-border bg-muted/40 px-2 py-1.5 space-y-1">
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className="text-muted-foreground truncate">Cierre {prevMonthLabel}</span>
                    <span className="privacy-sensitive font-mono font-semibold shrink-0 text-foreground">
                      {formatCurrency(prevMonthClosingARS)}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-1 text-xs">
                    <span className="flex items-center gap-0.5 text-muted-foreground">
                      <ArrowRight className="h-3 w-3 shrink-0" />
                      <span className="truncate">Mes actual</span>
                    </span>
                    <span
                      className={cn(
                        "privacy-sensitive font-mono font-semibold shrink-0",
                        currentMonthNetARS >= 0 ? "text-income" : "text-expense",
                      )}
                    >
                      {currentMonthNetARS >= 0 ? "+" : ""}
                      {formatCurrency(currentMonthNetARS)}
                    </span>
                  </div>
                </div>
              )}

              <div className="text-[10px] text-muted-foreground">{footerText}</div>
            </div>
          </div>

          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            <Landmark className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
