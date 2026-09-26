"use client"

import { Landmark, CircleHelp } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/popover"
import { cn } from "@/lib/utils"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"

interface BalanceData {
  balance: { ars: number; usd_oficial: number; usd_crypto: number }
  firstTransactionDate: string | null
}

interface SaldoActualCardProps {
  cumulativeBalance: BalanceData | null
  prevMonthLabel: string
  prevMonthClosingARS?: number
}

export function SaldoActualCard({ cumulativeBalance, prevMonthLabel, prevMonthClosingARS }: SaldoActualCardProps) {
  const ars = cumulativeBalance?.balance.ars ?? 0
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

  const tooltipText = `Saldo acumulado desde el primer registro: suma de todos los ingresos menos egresos y transferencias que impactan balance, en todos los meses hasta hoy. El desglose muestra cómo se llegó a este total desde el cierre de ${prevMonthLabel}.`

  const footerText = cumulativeBalance?.firstTransactionDate
    ? `desde ${formatDateOnlyCompactAR(cumulativeBalance.firstTransactionDate)}`
    : "sin registros"

  const showPrevClosing = prevMonthClosingARS !== undefined

  return (
    <Card className="border border-border h-full flex flex-col">
      <CardContent className="p-4 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="flex-1 min-w-0 overflow-hidden space-y-1">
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
              className={cn(
                "privacy-sensitive whitespace-nowrap font-mono text-2xl font-bold leading-tight tracking-tight tabular-nums",
                valueVariant === "income" && "text-income",
                valueVariant === "expense" && "text-expense",
              )}
            >
              {cumulativeBalance ? formatCurrency(cumulativeBalance.balance.ars) : "—"}
            </p>

            <div className="space-y-3">
              {/* Cifras de apoyo con peso real: antes eran renglones de 10px
                  que obligaban a entrecerrar los ojos. */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border/60 pt-3">
                <div className="min-w-0">
                  <p className="tri-label">USD Of.</p>
                  <p className="privacy-sensitive truncate font-mono text-sm font-semibold tabular-nums">
                    {cumulativeBalance ? formatUSD(cumulativeBalance.balance.usd_oficial) : "—"}
                  </p>
                </div>
                <div className="min-w-0">
                  <p className="tri-label">USD Crypto</p>
                  <p className="privacy-sensitive truncate font-mono text-sm font-semibold tabular-nums">
                    {cumulativeBalance ? formatUSD(cumulativeBalance.balance.usd_crypto) : "—"}
                  </p>
                </div>

                {/* El cierre del mes previo no aparece en ninguna otra parte del
                    resumen, a diferencia del neto del mes, que "Balance del mes"
                    ya muestra como cifra principal. */}
                {showPrevClosing && (
                  <div className="col-span-2 min-w-0">
                    <p className="tri-label">Cierre {prevMonthLabel}</p>
                    <p className="privacy-sensitive truncate font-mono text-base font-bold tabular-nums">
                      {formatCurrency(prevMonthClosingARS)}
                    </p>
                  </div>
                )}
              </div>

              <div className="text-[10px] text-muted-foreground">{footerText}</div>
            </div>
          </div>

          <div className="flex h-10 w-10 shrink-0 items-center justify-center bg-muted text-muted-foreground">
            <Landmark className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
