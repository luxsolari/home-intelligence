"use client"

import { PartialDiagnosticsDialog } from "@/features/dashboard/ui/partial-diagnostics-dialog"
import type { Diagnostics } from "@/features/dashboard/partial-diagnostics"
import { useTransition } from "react"
import { CircleHelp, Clock, Landmark, Loader2, RefreshCw, TrendingDown, Wifi } from "lucide-react"
import { Button } from "@/components/ui/form-basics"
import { Badge, Card, CardContent, SparklineChart } from "@/components/ui/display"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/floating"
import {
  buildProjectionConfigChips,
  resolveProjectionSplit,
  type ProjectionModel,
  type ProjectionSplit,
} from "@/features/projections/rules"
import { upsertSetting } from "@/features/settings/actions"
import { formatDateOnlyCompactAR } from "@/lib/date-utils"
import type { NetWorthBreakdown } from "@/lib/money-utils"
import { cn, getCategoryBadgeStyle, getChangeBadgeStyle } from "@/lib/utils"

interface NetWorthCardProps {
  breakdown: NetWorthBreakdown
  unpricedAssets?: number
  liquidPartial?: { ars: boolean; usd: boolean }
}

function formatUsd(value: number): string {
  return `US$${Number(value).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

function formatArs(value: number): string {
  return `$${Number(value).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function NetWorthCard({ breakdown, unpricedAssets = 0, liquidPartial }: NetWorthCardProps) {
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
            {(liquidPartial?.ars || liquidPartial?.usd) && <p className="text-xs text-muted-foreground">Parcial: faltan saldos de cuentas {liquidPartial.ars && "ARS"}{liquidPartial.ars && liquidPartial.usd && " y "}{liquidPartial.usd && "USD"}. Se muestra el subtotal conocido.</p>}
            {unpricedAssets > 0 && <p className="text-xs text-muted-foreground">Total parcial: hay activos sin cotización que no están incluidos.</p>}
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
  partial?: { ars: boolean; usd_oficial: boolean; usd_crypto: boolean }
  previousClosingPartial?: boolean
  diagnostics?: Diagnostics
  diagnosticsDate?: string
  previousDate?: string | null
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

  const tooltipText = `Subtotal de referencias conocidas y equivalentes registrados de movimientos posteriores a cada referencia, hasta hoy. Es parcial si faltan referencias o hay movimientos sin fecha; no convierte saldos de cuentas. El desglose usa el cierre de ${prevMonthLabel}.`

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
              {cumulativeBalance?.partial?.ars && "Parcial · "}{cumulativeBalance ? formatCurrency(cumulativeBalance.balance.ars) : "—"}
            </p>

            {cumulativeBalance?.partial?.ars && <PartialDiagnosticsDialog diagnostics={cumulativeBalance.diagnostics ?? { status: "unavailable" }} currency="ars" label="current" date={cumulativeBalance.diagnosticsDate ?? null} title="Saldo actual" />}
            <div className="space-y-3">
              {/* Keep supporting figures large enough to read. */}
              <div className="grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border/60 pt-3">
                <div className="min-w-0">
                  <p className="tri-label">USD Of.</p>
                  <p className="privacy-sensitive truncate font-mono text-sm font-semibold tabular-nums">
                    {cumulativeBalance?.partial?.usd_oficial && "Parcial · "}{cumulativeBalance ? formatUSD(cumulativeBalance.balance.usd_oficial) : "—"}
                  </p>
                  {cumulativeBalance?.partial?.usd_oficial && <PartialDiagnosticsDialog diagnostics={cumulativeBalance.diagnostics ?? { status: "unavailable" }} currency="usd_oficial" label="current" date={cumulativeBalance.diagnosticsDate ?? null} title="Saldo actual" />}
                </div>
                <div className="min-w-0">
                  <p className="tri-label">USD Crypto</p>
                  <p className="privacy-sensitive truncate font-mono text-sm font-semibold tabular-nums">
                    {cumulativeBalance?.partial?.usd_crypto && "Parcial · "}{cumulativeBalance ? formatUSD(cumulativeBalance.balance.usd_crypto) : "—"}
                  </p>
                  {cumulativeBalance?.partial?.usd_crypto && <PartialDiagnosticsDialog diagnostics={cumulativeBalance.diagnostics ?? { status: "unavailable" }} currency="usd_crypto" label="current" date={cumulativeBalance.diagnosticsDate ?? null} title="Saldo actual" />}
                </div>

                {/* Previous-month closing balance appears only here; the
                    current monthly net already has its own main card. */}
                {showPrevClosing && (
                  <div className="col-span-2 min-w-0">
                    <p className="tri-label">Cierre {prevMonthLabel}</p>
                    <p className="privacy-sensitive truncate font-mono text-base font-bold tabular-nums">
                      {cumulativeBalance?.previousClosingPartial && "Parcial · "}{formatCurrency(prevMonthClosingARS)}
                    </p>
                    {cumulativeBalance?.previousClosingPartial && <PartialDiagnosticsDialog diagnostics={cumulativeBalance.diagnostics ?? { status: "unavailable" }} currency="ars" label="previous" date={cumulativeBalance.previousDate ?? null} title={`Cierre ${prevMonthLabel}`} />}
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

// Projection and savings summary
/** Cycle order for the three projection models. */
const MODEL_CYCLE: ProjectionModel[] = ["prorated_current", "actual_to_date", "last_month"]

const CHIP_HINT: Record<string, string> = {
  model: "Cambiar el modelo de proyección",
  transfers: "Incluir o excluir las transferencias que impactan balance",
  scheduled: "Incluir o excluir los gastos programados",
}

interface ProjectionCardProps {
  projectionModel: ProjectionModel
  projectionIncludesTransfers: boolean
  projectionIncludesScheduledExpenses: boolean
  projectedIsDegenerate: boolean
  actualIsDegenerate: boolean
  savingsRateProjected: number
  projectedExpenseRate: number
  savingsRateActual: number
  currentExpenseRate: number
  projectedSavingsAmount: number
  projectedExpenses: number
  actualSavingsAmount: number
  actualExpensesForProjection: number
}

const formatCurrency = (value: number) =>
  new Intl.NumberFormat("es-AR", {
    style: "currency",
    currency: "ARS",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value)

const formatPercent = (value: number) => `${value.toFixed(2)}%`

// Explain each projection model in the tooltip.
const projectionModelExplanation: Record<ProjectionModel, string> = {
  prorated_current: "Extrapolación mensual: toma el ritmo de ingresos y gastos de lo que va del mes y lo proyecta al mes completo",
  actual_to_date: "Sin proyección: muestra solo los montos reales ocurridos hasta hoy, sin estimar el resto del mes",
  last_month: "Mes anterior: usa el resultado del mes anterior como estimación de cierre",
}

// Amounts mode shows ARS values when a percentage split has no valid basis.
function SplitBar({
  split,
  height,
  labeled,
}: {
  split: ProjectionSplit
  height: "thick" | "thin"
  // Add screen-reader labels when the row has no visible label of its own.
  labeled?: boolean
}) {
  if (split.mode === "amounts") {
    return (
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span
          className={cn(
            "privacy-sensitive font-mono",
            split.savingsAmount < 0 ? "text-expense" : "text-income",
          )}
        >
          {labeled && <span className="sr-only">Ahorro: </span>}
          {formatCurrency(split.savingsAmount)}
        </span>
        <span
          className={cn(
            "privacy-sensitive font-mono",
            split.expenseAmount < 0 ? "text-income" : "text-expense",
          )}
        >
          {labeled && <span className="sr-only">Gasto: </span>}
          {formatCurrency(split.expenseAmount)}
        </span>
      </div>
    )
  }

  return (
    <div
      className={cn(
        "privacy-sensitive flex w-full overflow-hidden bg-muted",
        height === "thick" ? "h-2" : "h-1",
      )}
      role="presentation"
    >
      <div className="bg-income" style={{ width: `${split.savingsBarWidth}%` }} />
      <div className="bg-expense" style={{ width: `${split.expenseBarWidth}%` }} />
    </div>
  )
}

export function ProjectionCard({
  projectionModel,
  projectionIncludesTransfers,
  projectionIncludesScheduledExpenses,
  projectedIsDegenerate,
  actualIsDegenerate,
  savingsRateProjected,
  projectedExpenseRate,
  savingsRateActual,
  currentExpenseRate,
  projectedSavingsAmount,
  projectedExpenses,
  actualSavingsAmount,
  actualExpensesForProjection,
}: ProjectionCardProps) {
  const projectedSplit = resolveProjectionSplit({
    isDegenerate: projectedIsDegenerate,
    savingsRate: savingsRateProjected,
    expenseRate: projectedExpenseRate,
    savingsAmount: projectedSavingsAmount,
    expenseAmount: projectedExpenses,
  })

  const actualSplit = resolveProjectionSplit({
    isDegenerate: actualIsDegenerate,
    savingsRate: savingsRateActual,
    expenseRate: currentExpenseRate,
    savingsAmount: actualSavingsAmount,
    expenseAmount: actualExpensesForProjection,
  })

  const chips = buildProjectionConfigChips(
    projectionModel,
    projectionIncludesTransfers,
    projectionIncludesScheduledExpenses,
  )

  // Per-user preference; the household value remains the default.
  const [pending, startTransition] = useTransition()

  function toggleChip(key: string) {
    startTransition(async () => {
      if (key === "model") {
        const next = MODEL_CYCLE[(MODEL_CYCLE.indexOf(projectionModel) + 1) % MODEL_CYCLE.length]
        await upsertSetting("projection_model", next)
        return
      }
      if (key === "transfers") {
        await upsertSetting("projection_include_transfers", projectionIncludesTransfers ? "false" : "true")
        return
      }
      if (key === "scheduled") {
        await upsertSetting(
          "projection_include_scheduled_expenses",
          projectionIncludesScheduledExpenses ? "false" : "true",
        )
      }
    })
  }

  const tooltipText = `Estimación de cierre de mes: ahorro e ingreso proyectados contra gasto proyectado. ${
    projectionModelExplanation[projectionModel]
  }. Para esta proyección, ${
    projectionIncludesTransfers
      ? "se incluyen todas las transferencias que impactan balance excepto a ahorros"
      : "no se incluyen transferencias"
  }${
    projectionModel !== "actual_to_date"
      ? projectionIncludesScheduledExpenses
        ? ", y se incluyen los gastos programados futuros"
        : ", y no se incluyen los gastos programados futuros"
      : ""
  }. La barra fina muestra el mismo reparto con los valores reales a la fecha. Cuando el ingreso proyectado es insuficiente para expresar un porcentaje con sentido, se muestran los montos en pesos en su lugar.`

  return (
    <Card className="border border-border h-full flex flex-col">
      <CardContent className="p-4 flex flex-col flex-1">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted-foreground">
              <span className="leading-tight">Proyección de cierre</span>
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

            <div className="space-y-1.5">
              <SplitBar split={projectedSplit} height="thick" />
              {projectedSplit.mode === "ratio" && (
                <div className="flex items-baseline justify-between gap-2">
                  <span
                    className={cn(
                      "privacy-sensitive whitespace-nowrap font-mono text-2xl font-bold tracking-tight tabular-nums",
                      projectedSplit.savingsPercent < 0 ? "text-expense" : "text-income",
                    )}
                  >
                    {formatPercent(projectedSplit.savingsPercent)}
                  </span>
                  <span
                    className={cn(
                      "privacy-sensitive font-mono text-sm [font-variant-numeric:tabular-nums] whitespace-nowrap",
                      projectedSplit.expensePercent < 0 ? "text-income" : "text-expense",
                    )}
                  >
                    {formatPercent(projectedSplit.expensePercent)}
                  </span>
                </div>
              )}
              <div className="flex items-baseline justify-between gap-2 text-[10px] uppercase tracking-wide text-muted-foreground">
                <span>Ahorro</span>
                <span>Gasto</span>
              </div>
            </div>

            <div className="space-y-1">
              <span className="text-[10px] uppercase tracking-wide text-muted-foreground">A la fecha</span>
              <SplitBar split={actualSplit} height="thin" labeled />
              {actualSplit.mode === "ratio" && (
                <div className="flex items-baseline justify-between gap-2 text-[11px]">
                  <span
                    className={cn(
                      "privacy-sensitive font-mono [font-variant-numeric:tabular-nums]",
                      actualSplit.savingsPercent < 0 ? "text-expense" : "text-income",
                    )}
                  >
                    <span className="sr-only">Ahorro: </span>
                    {formatPercent(actualSplit.savingsPercent)}
                  </span>
                  <span
                    className={cn(
                      "privacy-sensitive font-mono [font-variant-numeric:tabular-nums]",
                      actualSplit.expensePercent < 0 ? "text-income" : "text-expense",
                    )}
                  >
                    <span className="sr-only">Gasto: </span>
                    {formatPercent(actualSplit.expensePercent)}
                  </span>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1 pt-1">
              {chips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => toggleChip(chip.key)}
                  disabled={pending}
                  title={CHIP_HINT[chip.key]}
                  aria-label={`${CHIP_HINT[chip.key] ?? chip.label}. Ahora: ${chip.label}`}
                  className="border border-border px-1.5 py-0.5 font-mono text-[10px] tracking-wide text-muted-foreground transition-colors hover:border-foreground hover:text-foreground focus-visible:border-foreground focus-visible:text-foreground disabled:opacity-40"
                >
                  {chip.label}
                </button>
              ))}
              {pending && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
            </div>
          </div>

          <div className="flex h-10 w-10 shrink-0 items-center justify-center bg-muted text-muted-foreground">
            <TrendingDown className="h-5 w-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

interface ExchangeRate {
  type: string
  label: string
  buy: number
  sell: number
  spread: number
}

interface ExchangeRatesPanelProps {
  rates: ExchangeRate[]
  lastUpdated: string
  sparklineByType?: Record<string, number[]>
  onRefresh?: () => void
}

function median(values: number[]): number {
  if (values.length === 0) return 0
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

function average(values: number[]): number {
  if (values.length === 0) return 0
  return values.reduce((sum, value) => sum + value, 0) / values.length
}

export function ExchangeRatesPanel({ rates, lastUpdated, sparklineByType = {}, onRefresh }: ExchangeRatesPanelProps) {
  const buyValues = rates.map((rate) => rate.buy)
  const sellValues = rates.map((rate) => rate.sell)
  const spreadValues = rates.map((rate) => rate.spread)

  const formatRate = (value: number) => {
    return new Intl.NumberFormat("es-AR", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value)
  }

  const formatRange = (values: number[]) => {
    if (!values || values.length === 0) return null
    const min = Math.min(...values)
    const max = Math.max(...values)
    const delta = max - min
    const base = min > 0 ? min : values[0] || 1
    const pct = base > 0 ? (delta / base) * 100 : 0
    return {
      delta,
      pct,
      positive: values[values.length - 1] >= values[0],
    }
  }

  const format24h = (values: number[]) => {
    if (!values || values.length < 2) return null
    const previous = values[values.length - 2]
    const latest = values[values.length - 1]
    if (!Number.isFinite(previous) || previous === 0) return null
    const pct = ((latest - previous) / previous) * 100
    return {
      pct,
      positive: pct >= 0,
    }
  }

  return (
    <Card className="p-6 flex flex-col">
      <div className="space-y-4 flex flex-col flex-1">
        {/* Header -- matches CryptoPricesPanel style */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <Wifi className="h-4 w-4 text-income" />
            <div>
              <h3 className="font-display text-lg font-semibold">Dolar en Vivo</h3>
              <p className="text-sm text-muted-foreground">
                Ultimo snapshot guardado en historial
                {lastUpdated && (
                  <span className="ml-2 inline-flex items-center gap-1">
                    <Clock className="h-3 w-3" /> {lastUpdated}
                  </span>
                )}
              </p>
            </div>
          </div>

          {onRefresh && (
            <Button variant="outline" size="sm" onClick={onRefresh}>
              <RefreshCw className="mr-2 h-3.5 w-3.5" />
              Refrescar
            </Button>
          )}
        </div>

        <CardContent className="@container p-0">
          <div className="space-y-3">
            {/* Header row */}
            <div className="grid grid-cols-4 gap-2 text-xs font-medium uppercase tracking-wider text-muted-foreground @min-[42rem]:grid-cols-[84px_1fr_1fr_72px_72px_152px_72px]">
              <span>Tipo</span>
              <span className="text-right">Compra</span>
              <span className="text-right">Venta</span>
              <span className="hidden @min-[42rem]:flex @min-[42rem]:justify-end">
                <span className="w-[72px] text-center">24h</span>
              </span>
              <span className="hidden @min-[42rem]:flex @min-[42rem]:justify-end">
                <span className="w-[72px] text-center">7d</span>
              </span>
              <span className="hidden @min-[42rem]:block">
                <div className="flex justify-end gap-2">
                  <span className="w-[72px] text-center">30d</span>
                  <span className="w-[72px]" aria-hidden="true" />
                </div>
              </span>
              <span className="text-right">Spread</span>
            </div>

            {/* Rates */}
            {rates.map((rate) => (
              <div key={rate.type} className="grid grid-cols-4 items-center gap-2 text-sm @min-[42rem]:grid-cols-[84px_1fr_1fr_72px_72px_152px_72px]">
                <div className="flex items-center gap-2">
                  <Badge className={cn("text-xs font-normal", getCategoryBadgeStyle())}>
                    {rate.label}
                  </Badge>
                </div>
                <span className="privacy-sensitive text-right font-mono text-income">${formatRate(rate.buy)}</span>
                <span className="privacy-sensitive text-right font-mono text-expense">${formatRate(rate.sell)}</span>

                <div className="hidden @min-[42rem]:flex @min-[42rem]:justify-end">
                  {sparklineByType[rate.type] && sparklineByType[rate.type].length > 0 ? (
                    (() => {
                      const dayChange = format24h(sparklineByType[rate.type])
                      if (!dayChange) return <span className="text-[10px] text-muted-foreground">-</span>
                      return (
                        <Badge className={cn("w-[72px] justify-center font-mono text-[11px] tabular-nums", getChangeBadgeStyle(dayChange.positive))}>
                          {`${dayChange.pct >= 0 ? "+" : ""}${dayChange.pct.toFixed(2)}%`}
                        </Badge>
                      )
                    })()
                  ) : (
                    <span className="text-[10px] text-muted-foreground">-</span>
                  )}
                </div>

                <div className="hidden @min-[42rem]:flex @min-[42rem]:justify-end">
                  {sparklineByType[rate.type] && sparklineByType[rate.type].length > 0 ? (
                    (() => {
                      const range7d = formatRange(sparklineByType[rate.type].slice(-7))
                      if (!range7d) return <span className="text-[10px] text-muted-foreground">-</span>
                      return (
                        <Badge
                          className={cn("w-[72px] justify-center font-mono text-[11px] tabular-nums", getChangeBadgeStyle(range7d.positive))}
                        >
                          {range7d.pct.toFixed(2)}%
                        </Badge>
                      )
                    })()
                  ) : (
                    <span className="text-[10px] text-muted-foreground">-</span>
                  )}
                </div>

                <div className="hidden @min-[42rem]:flex @min-[42rem]:justify-end">
                  {sparklineByType[rate.type] && sparklineByType[rate.type].length > 0 ? (
                    <div className="flex items-center justify-end gap-2">
                      {(() => {
                        const range = formatRange(sparklineByType[rate.type])
                        if (!range) return null
                        return (
                          <Badge
                            className={cn("w-[72px] justify-center font-mono text-[11px] tabular-nums", getChangeBadgeStyle(range.positive))}
                          >
                            {range.pct.toFixed(2)}%
                          </Badge>
                        )
                      })()}
                      <div className="flex h-8 w-[72px] items-center justify-center text-foreground">
                        <div className="h-8 w-16">
                          <SparklineChart
                            data={sparklineByType[rate.type].map((value, index) => ({ value, date: String(index) }))}
                            height={28}
                            emphasizeVariation
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="flex h-6 items-center text-[10px] text-muted-foreground">-</div>
                  )}
                </div>
                <span className="privacy-sensitive text-right font-mono text-muted-foreground">{formatRate(rate.spread)}</span>
              </div>
            ))}
          </div>

          {/* Calculated Averages */}
          {rates.length > 0 && (
            <div className="mt-4 border-t border-border pt-3">
              <div className="grid grid-cols-2 gap-4 text-xs">
                <div>
                  <span className="text-muted-foreground">Mediana compra</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">
                    ${formatRate(median(buyValues))}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Promedio compra</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">
                    ${formatRate(average(buyValues))}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Mediana venta</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">
                    ${formatRate(median(sellValues))}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Promedio venta</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">
                    ${formatRate(average(sellValues))}
                  </p>
                </div>
                <div>
                  <span className="text-muted-foreground">Mediana spread</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">{formatRate(median(spreadValues))}</p>
                </div>
                <div>
                  <span className="text-muted-foreground">Promedio spread</span>
                  <p className="privacy-sensitive font-mono text-sm font-medium">{formatRate(average(spreadValues))}</p>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </div>
    </Card>
  )
}
