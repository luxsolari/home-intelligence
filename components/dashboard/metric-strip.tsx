import type React from "react"
import { ArrowUpRight, ArrowDownRight, CircleHelp } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { cn } from "@/lib/utils"

export interface MetricStripItem {
  label: string
  help?: React.ReactNode
  value: string
  change: number | null
  changeLabel?: string
  // "income": subir es favorable. "expense": subir es desfavorable.
  variant: "income" | "expense"
}

interface MetricStripProps {
  left: MetricStripItem
  right: MetricStripItem
}

function StripHalf({ item, align }: { item: MetricStripItem; align: "start" | "end" }) {
  // Se copia a una const local para que TypeScript estreche el tipo: el
  // estrechamiento sobre item.change (acceso a propiedad) es mas fragil.
  const change = item.change
  const hasNumericChange = change !== null
  const isPositive = hasNumericChange && change > 0
  const isNegative = hasNumericChange && change < 0
  const isFavorable = item.variant === "expense" ? isNegative : isPositive

  return (
    <div
      className={cn(
        "flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1",
        align === "end" && "sm:justify-end",
      )}
    >
      <span className="flex items-center gap-1.5 whitespace-nowrap text-xs font-medium uppercase tracking-wider text-muted-foreground">
        {item.label}
        {item.help && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button type="button" aria-label="Info" className="inline-flex">
                <CircleHelp className="h-3 w-3 text-muted-foreground/80" />
              </button>
            </TooltipTrigger>
            <TooltipContent side="top" sideOffset={6} className="max-w-72 text-[11px] leading-relaxed">
              {item.help}
            </TooltipContent>
          </Tooltip>
        )}
      </span>
      <span
        className={cn(
          "privacy-sensitive whitespace-nowrap font-serif text-base font-bold tracking-tight [font-variant-numeric:tabular-nums]",
          item.variant === "income" ? "text-income" : "text-expense",
        )}
      >
        {item.value}
      </span>
      <span className="flex items-center gap-0.5 whitespace-nowrap text-[11px]">
        {isPositive && <ArrowUpRight className={cn("h-3 w-3", isFavorable ? "text-income" : "text-expense")} />}
        {isNegative && <ArrowDownRight className={cn("h-3 w-3", isFavorable ? "text-income" : "text-expense")} />}
        <span
          className={cn(
            "privacy-sensitive",
            !hasNumericChange && "text-muted-foreground",
            // Sin color cuando change es exactamente 0: ni favorable ni desfavorable.
            (isPositive || isNegative) && (isFavorable ? "text-income" : "text-expense"),
          )}
        >
          {hasNumericChange ? `${isPositive ? "+" : ""}${change.toFixed(2)}%` : "N/A"}
        </span>
        {item.changeLabel && <span className="text-muted-foreground">{item.changeLabel}</span>}
      </span>
    </div>
  )
}

export function MetricStrip({ left, right }: MetricStripProps) {
  return (
    // py-0 es necesario: Card trae py-6 propio, que haria la franja ~48px mas alta.
    <Card className="border border-border py-0">
      <CardContent className="grid grid-cols-2 items-center gap-0 p-0">
        <div className="px-4 py-3">
          <StripHalf item={left} align="start" />
        </div>
        <div className="border-l border-border px-4 py-3">
          <StripHalf item={right} align="end" />
        </div>
      </CardContent>
    </Card>
  )
}
