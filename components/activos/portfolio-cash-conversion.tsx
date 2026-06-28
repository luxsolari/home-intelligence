"use client"

import { useState, useEffect } from "react"
import { ArrowDown, ArrowLeftRight } from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { AmountInput } from "@/components/ui/amount-input"
import { convertPortfolioCash } from "@/lib/actions/accounts"
import { useToast } from "@/hooks/use-toast"
import type { ExchangeRate } from "@/lib/types"

interface PortfolioCashConversionProps {
  portfolioId: string
  cashUsd: number
  cashArs: number
  exchangeRates?: ExchangeRate[]
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}

type Direction = "ARS_TO_USD" | "USD_TO_ARS"

export function PortfolioCashConversion({
  portfolioId,
  cashUsd,
  cashArs,
  exchangeRates = [],
  open,
  onOpenChange,
  onSuccess,
}: PortfolioCashConversionProps) {
  const { toast } = useToast()
  const [direction, setDirection] = useState<Direction>("ARS_TO_USD")
  const [amount, setAmount] = useState("")
  const [rate, setRate] = useState("")
  const [loading, setLoading] = useState(false)

  const cryptoRate = exchangeRates.find((r) => r.rate_type === "usd_crypto")?.sell_rate ?? 0

  // Pre-llenar la tasa al abrir
  useEffect(() => {
    if (open && cryptoRate > 0) setRate(String(cryptoRate))
  }, [open, cryptoRate])

  // Limpiar al cerrar
  useEffect(() => {
    if (!open) {
      setAmount("")
      setRate(cryptoRate > 0 ? String(cryptoRate) : "")
      setDirection("ARS_TO_USD")
    }
  }, [open, cryptoRate])

  const parsedAmount = Number.parseFloat(amount) || 0
  const parsedRate = Number.parseFloat(rate) || 0

  const resultAmount =
    direction === "ARS_TO_USD"
      ? parsedRate > 0 ? parsedAmount / parsedRate : 0
      : parsedAmount * parsedRate

  const sourceLabel = direction === "ARS_TO_USD" ? "ARS" : "USD"
  const targetLabel = direction === "ARS_TO_USD" ? "USD" : "ARS"
  const sourceAvailable = direction === "ARS_TO_USD" ? cashArs : cashUsd
  const fromCurrency: "ARS" | "USD" = direction === "ARS_TO_USD" ? "ARS" : "USD"

  const fmtUsd = (v: number) =>
    new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v)

  const fmtArs = (v: number) =>
    new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(v)

  const fmt = (v: number, currency: "ARS" | "USD") =>
    currency === "ARS" ? fmtArs(v) : fmtUsd(v)

  const isValid =
    parsedAmount > 0 &&
    parsedRate > 0 &&
    parsedAmount <= sourceAvailable

  async function handleConvert() {
    if (!isValid) return
    setLoading(true)
    try {
      const result = await convertPortfolioCash(portfolioId, fromCurrency, parsedAmount, parsedRate)
      if (result.success) {
        toast({
          title: "Conversión realizada",
          description: `${fmt(parsedAmount, fromCurrency)} convertidos a ${fmt(resultAmount, targetLabel as "ARS" | "USD")}.`,
        })
        onOpenChange(false)
        onSuccess()
      } else {
        toast({
          title: "Error",
          description: result.error ?? "No se pudo realizar la conversión",
          variant: "destructive",
        })
      }
    } finally {
      setLoading(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full sm:max-w-sm">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <ArrowLeftRight className="h-4 w-4" />
            Convertir Efectivo
          </SheetTitle>
          <SheetDescription>
            Convertí entre tu pool de pesos y dólares dentro de la cartera.
          </SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-5 px-4 pb-6 overflow-y-auto">
          {/* Selector de dirección */}
          <div className="flex rounded-lg border overflow-hidden">
            <button
              type="button"
              onClick={() => setDirection("ARS_TO_USD")}
              className={`flex-1 py-2 text-sm font-medium transition-colors ${
                direction === "ARS_TO_USD"
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              ARS → USD
            </button>
            <button
              type="button"
              onClick={() => setDirection("USD_TO_ARS")}
              className={`flex-1 py-2 text-sm font-medium transition-colors ${
                direction === "USD_TO_ARS"
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              USD → ARS
            </button>
          </div>

          {/* Monto a convertir */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="conv-amount">
                Monto en {sourceLabel}
              </Label>
              <button
                type="button"
                className="text-[11px] text-muted-foreground underline-offset-2 hover:underline"
                onClick={() => setAmount(String(sourceAvailable))}
              >
                Máx: {fmt(sourceAvailable, fromCurrency)}
              </button>
            </div>
            <AmountInput
              id="conv-amount"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
            />
            {parsedAmount > sourceAvailable && (
              <p className="text-xs text-destructive">
                Fondos insuficientes (disponible: {fmt(sourceAvailable, fromCurrency)})
              </p>
            )}
          </div>

          {/* Tipo de cambio */}
          <div className="space-y-1.5">
            <Label htmlFor="conv-rate">
              Tipo de cambio (ARS por USD)
            </Label>
            <AmountInput
              id="conv-rate"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
              placeholder="0.00"
            />
            {cryptoRate > 0 && (
              <p className="text-[11px] text-muted-foreground">
                Referencia cripto: {fmtArs(cryptoRate)} por USD
              </p>
            )}
          </div>

          {/* Vista previa del resultado */}
          {parsedAmount > 0 && parsedRate > 0 && (
            <div className="rounded-lg border bg-muted/40 p-3 space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Entregás</span>
                <span className="font-mono font-semibold">{fmt(parsedAmount, fromCurrency)}</span>
              </div>
              <div className="flex justify-center">
                <ArrowDown className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Recibís</span>
                <span className="font-mono font-bold text-income">{fmt(resultAmount, targetLabel as "ARS" | "USD")}</span>
              </div>
            </div>
          )}

          <Button
            className="w-full"
            disabled={!isValid || loading}
            onClick={handleConvert}
          >
            {loading ? "Convirtiendo..." : `Convertir ${sourceLabel} → ${targetLabel}`}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  )
}
