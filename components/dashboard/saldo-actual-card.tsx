"use client"

import { Landmark, CircleHelp, ArrowRight } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"

interface BalanceData {
  balance: { ars: number; usd_oficial: number; usd_crypto: number }
  firstTransactionDate: string | null
}

interface SaldoActualCardProps {
  cumulativeBalance: BalanceData | null
  prevMonthLabel: string
  currentMonthNetARS?: number
  prevMonthClosingARS?: number
}

export function SaldoActualCard({ cumulativeBalance, prevMonthLabel, currentMonthNetARS, prevMonthClosingARS }: SaldoActualCardProps) {
  const ars = cumulativeBalance?.balance.ars ?? 0
  const valueVariant = ars < 0 ? "expense" : ars > 0 ? "income" : "default"

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)

  // Sin decimales para el valor principal: el card es angosto y los centavos no aportan
  // en un total de referencia rápida. La precisión completa queda en el tooltip (title).
  const formatCurrencyWhole = (value: number) =>
    new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      maximumFractionDigits: 0,
    }).format(value)

  const formatUSD = (value: number) =>
    new Intl.NumberFormat("es-AR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)

  const formatCurrencyCompact = (value: number) =>
    new Intl.NumberFormat("es-AR", {
      style: "currency",
      currency: "ARS",
      notation: "compact",
      maximumFractionDigits: 1,
    }).format(value)

  const tooltipText = `Saldo acumulado desde el primer registro: suma de todos los ingresos menos egresos y transferencias que impactan balance, en todos los meses hasta hoy. El desglose muestra cómo se llegó a este total desde el cierre de ${prevMonthLabel}.`

  const footerText = cumulativeBalance?.firstTransactionDate
    ? `desde ${formatDateOnlyCompactAR(cumulativeBalance.firstTransactionDate)}`
    : "sin registros"

  const showBreakdown = currentMonthNetARS !== undefined && prevMonthClosingARS !== undefined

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

            <p
              title={cumulativeBalance ? formatCurrency(cumulativeBalance.balance.ars) : undefined}
              className={cn(
                "privacy-sensitive truncate font-serif text-2xl font-bold tracking-tight",
                valueVariant === "income" && "text-income",
                valueVariant === "expense" && "text-expense",
              )}
            >
              {cumulativeBalance ? formatCurrencyWhole(cumulativeBalance.balance.ars) : "—"}
            </p>

            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">USD Of.</span>
                <span className="privacy-sensitive font-mono">
                  {cumulativeBalance ? formatUSD(cumulativeBalance.balance.usd_oficial) : "—"}
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-muted-foreground">USD Crypto</span>
                <span className="privacy-sensitive font-mono">
                  {cumulativeBalance ? formatUSD(cumulativeBalance.balance.usd_crypto) : "—"}
                </span>
              </div>

              {/* Desglose: cierre mes previo -> delta mes en curso */}
              {showBreakdown && (
                <div className="mt-1.5 rounded-md border border-border bg-muted/40 px-2 py-1.5 space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 truncate text-[10px] text-muted-foreground">Cierre {prevMonthLabel}</span>
                    <span className="privacy-sensitive font-mono text-xs font-semibold shrink-0 text-foreground">
                      {formatCurrencyCompact(prevMonthClosingARS)}
                    </span>
                  </div>
                  <div className="flex min-w-0 items-baseline gap-2 justify-between">
                    <span className="flex min-w-0 items-center gap-0.5 text-[10px] text-muted-foreground">
                      <ArrowRight className="h-2.5 w-2.5 shrink-0" />
                      <span className="truncate">Mes actual</span>
                    </span>
                    <span
                      className={cn(
                        "privacy-sensitive font-mono text-xs font-semibold shrink-0",
                        currentMonthNetARS >= 0 ? "text-income" : "text-expense",
                      )}
                    >
                      {currentMonthNetARS >= 0 ? "+" : ""}
                      {formatCurrencyCompact(currentMonthNetARS)}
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
