"use client"

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"

interface PortfolioHealthCardProps {
  portfolioBalance: number
  deployedAmount: number
  exchangeRate?: number
}

export function PortfolioHealthCard({
  portfolioBalance,
  deployedAmount,
  exchangeRate = 1,
}: PortfolioHealthCardProps) {
  const cashAvailable = portfolioBalance - deployedAmount
  const deployedPercent =
    portfolioBalance > 0
      ? Math.min((deployedAmount / portfolioBalance) * 100, 100)
      : 0

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-sm font-medium text-muted-foreground">
          Valor Total del Portafolio
        </CardTitle>
        <div className="mt-1 space-y-0.5">
          <p className="privacy-sensitive font-mono text-2xl font-bold leading-tight">
            US${portfolioBalance.toFixed(2)}{" "}
            <span className="text-base font-semibold text-muted-foreground">USD</span>
          </p>
          <p className="privacy-sensitive font-mono text-sm text-muted-foreground">
            ${(portfolioBalance * exchangeRate).toFixed(2)} ARS
          </p>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Barra de distribución */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Distribuído</span>
            <span className="font-mono font-semibold">{deployedPercent.toFixed(1)}%</span>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full">
            <div
              className="bg-primary h-full transition-all"
              style={{ width: `${deployedPercent}%` }}
            />
            <div
              className="bg-muted h-full transition-all"
              style={{ width: `${100 - deployedPercent}%` }}
            />
          </div>
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary" />
              Distribuído
            </span>
            <span className="flex items-center gap-1">
              <span className="bg-muted-foreground/30 inline-block h-1.5 w-1.5 rounded-full" />
              Disponible
            </span>
          </div>
        </div>

        {/* Tarjetas de detalle */}
        <div className="grid grid-cols-2 gap-3">
          {/* Efectivo Disponible */}
          <div className="rounded-lg bg-muted/50 p-3 space-y-0.5">
            <p className="text-xs text-muted-foreground">Efectivo Disponible</p>
            <p className="privacy-sensitive font-mono text-sm font-bold leading-tight">
              US${cashAvailable.toFixed(2)}
            </p>
            <p className="privacy-sensitive font-mono text-[11px] text-muted-foreground">
              ${(cashAvailable * exchangeRate).toFixed(2)} ARS
            </p>
          </div>

          {/* Distribuído en Activos */}
          <div className="rounded-lg bg-primary/10 p-3 space-y-0.5">
            <p className="text-xs text-muted-foreground">Distribuído en Activos</p>
            <p className="privacy-sensitive font-mono text-sm font-bold leading-tight">
              US${deployedAmount.toFixed(2)}
            </p>
            <p className="privacy-sensitive font-mono text-[11px] text-muted-foreground">
              ${(deployedAmount * exchangeRate).toFixed(2)} ARS
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
