"use client"

import { useState } from "react"
import { ArrowLeftRight, DollarSign, Banknote } from "lucide-react"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import { AmountInput } from "@/components/ui/amount-input"
import { Label } from "@/components/ui/label"

interface PortfolioHealthCardProps {
  portfolioBalance: number   // initial_balance (presupuesto USD total: efectivo + desplegado)
  cashArs: number            // pool de efectivo en ARS
  deployedAmount: number     // suma de activos en USD
  exchangeRate?: number      // ARS por 1 USD
  onEditBalance?: (newBalance: number) => Promise<void>
  onConvert?: () => void
}

export function PortfolioHealthCard({
  portfolioBalance,
  cashArs,
  deployedAmount,
  exchangeRate = 1,
  onEditBalance,
  onConvert,
}: PortfolioHealthCardProps) {
  const [editingBalance, setEditingBalance] = useState(false)
  const [newBalance, setNewBalance] = useState<string>("")
  const [savingBalance, setSavingBalance] = useState(false)

  const cashUsd = portfolioBalance - deployedAmount
  const totalUsd = portfolioBalance + (exchangeRate > 0 ? cashArs / exchangeRate : 0)
  const deployedPercent = totalUsd > 0 ? Math.min((deployedAmount / totalUsd) * 100, 100) : 0

  const fmtUsd = (v: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)

  const fmtArs = (v: number) =>
    new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v)

  async function handleSaveBalance() {
    const balance = Number.parseFloat(newBalance)
    if (Number.isNaN(balance) || balance < 0 || !onEditBalance) return
    setSavingBalance(true)
    try {
      await onEditBalance(balance)
      setEditingBalance(false)
    } finally {
      setSavingBalance(false)
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-2">
          <div className="flex-1 min-w-0">
            <CardTitle className="text-sm font-medium text-muted-foreground">
              Valor Total del Portafolio
            </CardTitle>
            <div className="mt-1 space-y-0.5">
              <p className="privacy-sensitive font-mono text-2xl font-bold leading-tight">
                {fmtUsd(totalUsd)}{" "}
                <span className="text-base font-semibold text-muted-foreground">USD</span>
              </p>
              <p className="privacy-sensitive font-mono text-sm text-muted-foreground">
                {fmtArs(totalUsd * exchangeRate)} ARS
              </p>
            </div>
          </div>
          <div className="flex flex-shrink-0 gap-1.5">
            {onConvert && (cashArs > 0 || cashUsd > 0) && (
              <Button variant="outline" size="sm" onClick={onConvert}>
                <ArrowLeftRight className="mr-1.5 h-3.5 w-3.5" />
                Convertir
              </Button>
            )}
            {onEditBalance && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  if (!editingBalance) setNewBalance(portfolioBalance.toString())
                  setEditingBalance(!editingBalance)
                }}
              >
                {editingBalance ? "Cancelar" : "Editar"}
              </Button>
            )}
          </div>
        </div>

        {editingBalance && onEditBalance && (
          <div className="mt-4 space-y-2 border-t pt-3">
            <Label htmlFor="balance-input" className="text-xs">
              Presupuesto total USD (efectivo + desplegado)
            </Label>
            <div className="flex gap-2">
              <AmountInput
                id="balance-input"
                value={newBalance}
                onChange={(e) => setNewBalance(e.target.value)}
                placeholder="0.00"
                className="flex-1"
              />
              <Button onClick={handleSaveBalance} disabled={savingBalance} size="sm" className="flex-shrink-0">
                {savingBalance ? "Guardando..." : "Guardar"}
              </Button>
            </div>
          </div>
        )}
      </CardHeader>

      <CardContent className="space-y-4">
        {/* Barra de distribución */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">Distribuido en activos</span>
            <span className="font-mono font-semibold">{deployedPercent.toFixed(1)}%</span>
          </div>
          <div className="flex h-2.5 w-full overflow-hidden rounded-full">
            <div className="bg-primary h-full transition-all" style={{ width: `${deployedPercent}%` }} />
            <div className="bg-muted h-full transition-all" style={{ width: `${100 - deployedPercent}%` }} />
          </div>
          <div className="flex justify-between text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-primary" />
              Distribuido
            </span>
            <span className="flex items-center gap-1">
              <span className="bg-muted-foreground/30 inline-block h-1.5 w-1.5 rounded-full" />
              Disponible
            </span>
          </div>
        </div>

        {/* Tarjetas de detalle */}
        <div className="grid grid-cols-3 gap-2">
          {/* Efectivo USD */}
          <div className="rounded-lg bg-muted/50 p-2.5 space-y-0.5">
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <DollarSign className="h-3 w-3 flex-shrink-0" />
              <span>Efectivo USD</span>
            </div>
            <p className="privacy-sensitive font-mono text-sm font-bold leading-tight">
              {fmtUsd(cashUsd)}
            </p>
            <p className="privacy-sensitive font-mono text-[10px] text-muted-foreground">
              {fmtArs(cashUsd * exchangeRate)}
            </p>
          </div>

          {/* Efectivo ARS */}
          <div className="rounded-lg bg-muted/50 p-2.5 space-y-0.5">
            <div className="flex items-center gap-1 text-xs text-muted-foreground">
              <Banknote className="h-3 w-3 flex-shrink-0" />
              <span>Efectivo ARS</span>
            </div>
            <p className="privacy-sensitive font-mono text-sm font-bold leading-tight">
              {fmtArs(cashArs)}
            </p>
            <p className="privacy-sensitive font-mono text-[10px] text-muted-foreground">
              {fmtUsd(exchangeRate > 0 ? cashArs / exchangeRate : 0)}
            </p>
          </div>

          {/* Distribuido en Activos */}
          <div className="rounded-lg bg-primary/10 p-2.5 space-y-0.5">
            <p className="text-xs text-muted-foreground">Distribuido</p>
            <p className="privacy-sensitive font-mono text-sm font-bold leading-tight">
              {fmtUsd(deployedAmount)}
            </p>
            <p className="privacy-sensitive font-mono text-[10px] text-muted-foreground">
              {fmtArs(deployedAmount * exchangeRate)}
            </p>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
