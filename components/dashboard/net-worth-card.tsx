"use client"

import { CircleHelp, Landmark } from "lucide-react"
import { Card, CardContent } from "@/components/ui/card"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/popover"
import type { NetWorthBreakdown } from "@/lib/net-worth-utils"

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
