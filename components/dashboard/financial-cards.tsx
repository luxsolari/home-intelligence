"use client"

import { CircleHelp, Landmark } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/popover"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import type { NetWorthBreakdown } from "@/lib/net-worth-utils"
import { cn } from "@/lib/utils"

interface NetWorthCardProps {
  breakdown: NetWorthBreakdown
}

function formatUsd(value: number): string {
  return `US$${Number(value).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatArs(value: number): string {
  return `$${Number(value).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function NetWorthCard({ breakdown }: NetWorthCardProps) {
  return (
    <Card className="border border-border">
      <CardContent className="p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2 font-mono text-xs uppercase tracking-[0.14em] text-muted-foreground">
              <Landmark className="h-4 w-4" />
              <span>Patrimonio neto estimado</span>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button type="button" aria-label="Cómo se calcula el patrimonio neto" className="inline-flex">
                    <CircleHelp className="h-3.5 w-3.5 text-muted-foreground/80" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="top" sideOffset={6} className="max-w-80 text-[11px] leading-relaxed">
                  <div className="space-y-2">
                    <p>
                      Se calcula como cuentas bancarias, billeteras, reservas, tarjetas e inversiones, normalizado a USD con la cotización Cripto. Las tarjetas se incluyen como deuda si su saldo es negativo.
                    </p>
                    <div className="space-y-1 font-mono">
                      <p>Cuentas ARS: {formatArs(breakdown.liquidArs)} ÷ {formatArs(breakdown.rate)} = {formatUsd(breakdown.liquidArsUsd)}</p>
                      <p>Cuentas USD reales: {formatUsd(breakdown.liquidDirectUsd)}</p>
                      <p>Inversiones/Carteras ARS: {formatArs(breakdown.investmentArs)} ÷ {formatArs(breakdown.rate)} = {formatUsd(breakdown.investmentArsUsd)}</p>
                      <p>Inversiones USD: {formatUsd(breakdown.investmentDirectUsd)}</p>
                    </div>
                  </div>
                </TooltipContent>
              </Tooltip>
            </div>
            <p className="privacy-sensitive font-mono text-3xl font-bold tracking-tight tabular-nums">{formatUsd(breakdown.totalUsd)}</p>
            <p className="text-xs text-muted-foreground">cuentas + reservas + tarjetas + inversiones</p>
          </div>

          <div className="grid gap-2 sm:grid-cols-3 lg:min-w-[34rem]">
            <div className="border border-border p-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Cuentas y tarjetas</p>
              <p className="privacy-sensitive font-mono text-sm font-semibold">{formatUsd(breakdown.liquidUsd)}</p>
              <p className="privacy-sensitive mt-1 text-[11px] text-muted-foreground">
                {formatArs(breakdown.liquidArs)} + {formatUsd(breakdown.liquidDirectUsd)}
              </p>
            </div>
            <div className="border border-border p-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Carteras / Activos</p>
              <p className="privacy-sensitive font-mono text-sm font-semibold">{formatUsd(breakdown.investmentsUsd)}</p>
              <p className="privacy-sensitive mt-1 text-[11px] text-muted-foreground">
                {formatArs(breakdown.investmentArs)} + {formatUsd(breakdown.investmentDirectUsd)}
              </p>
            </div>
            <div className="border border-border p-3">
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-muted-foreground">Cotización usada</p>
              <p className="privacy-sensitive font-mono text-sm font-semibold">{formatArs(breakdown.rate)}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">USD Cripto</p>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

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
