"use client"

import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { AmountInput } from "@/components/ui/amount-input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { parseAmountAndTicker } from "@/lib/crypto-amount-parser"
import { createAsset, updateAsset } from "@/lib/actions/assets"
import { logClientError } from "@/lib/server-error-utils"
import { useToast } from "@/hooks/use-toast"
import type { Asset, CryptoPrice } from "@/lib/types"

type AssetType = "crypto" | "stocks" | "savings" | "other"

const ASSET_TYPE_OPTIONS: { value: AssetType; label: string }[] = [
  { value: "crypto", label: "Crypto" },
  { value: "stocks", label: "Acciones" },
  { value: "savings", label: "Reservas" },
  { value: "other", label: "Otro" },
]

interface AssetFormPanelProps {
  asset?: Asset
  accountId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  cryptoPrices?: CryptoPrice[]
}

export function AssetFormPanel({ asset, accountId, open, onOpenChange, cryptoPrices }: AssetFormPanelProps) {
  const { toast } = useToast()
  const isEdit = Boolean(asset)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [name, setName] = useState("")
  const [assetType, setAssetType] = useState<AssetType>("crypto")
  const [amountAndTicker, setAmountAndTicker] = useState("")
  const [ticker, setTicker] = useState("")
  const [amountUsd, setAmountUsd] = useState("")
  const [amountArs, setAmountArs] = useState("")
  const [platform, setPlatform] = useState("")
  const [notes, setNotes] = useState("")
  const [cryptoManualUsd, setCryptoManualUsd] = useState("")
  const [cryptoManualArs, setCryptoManualArs] = useState("")
  const [pricePerUnit, setPricePerUnit] = useState<{ usd: number; ars: number } | null>(null)
  const [manualOpen, setManualOpen] = useState(false)

  // Pre-llena (modo edición) o resetea (modo creación) los campos al abrir el panel.
  useEffect(() => {
    if (!open) return
    setName(asset?.name ?? "")
    setAssetType((asset?.asset_type as AssetType | null) ?? "crypto")
    setTicker(asset?.ticker ?? "")
    setAmountUsd(asset?.amount_usd != null ? String(asset.amount_usd) : "")
    setAmountArs(asset?.amount_ars != null ? String(asset.amount_ars) : "")
    setPlatform(asset?.platform ?? "")
    setNotes(asset?.notes ?? "")
    setPricePerUnit(null)
    if (asset?.asset_type === "crypto") {
      const hasStoredAmounts = (asset.amount_usd ?? 0) > 0
      setCryptoManualUsd(hasStoredAmounts ? String(asset.amount_usd) : "")
      setCryptoManualArs(hasStoredAmounts && (asset.amount_ars ?? 0) > 0 ? String(asset.amount_ars) : "")
      setManualOpen(hasStoredAmounts)
    } else {
      setCryptoManualUsd("")
      setCryptoManualArs("")
      setManualOpen(false)
    }
    if (asset?.asset_type === "crypto" && asset.quantity != null && asset.ticker) {
      setAmountAndTicker(`${asset.quantity} ${asset.ticker}`)
    } else {
      setAmountAndTicker("")
    }
  }, [open, asset])

  // Cuando cambia "cantidad ticker", busca el precio en la base de datos y auto-llena los campos.
  useEffect(() => {
    if (assetType !== "crypto" || !cryptoPrices || isEdit) return
    const parsed = parseAmountAndTicker(amountAndTicker.trim())
    if (!parsed.parsed || parsed.ticker === null || parsed.quantity === null) {
      setPricePerUnit(null)
      return
    }
    const price = cryptoPrices.find((p) => p.symbol.toUpperCase() === parsed.ticker!.toUpperCase())
    if (!price || price.price_usd <= 0) {
      setPricePerUnit(null)
      return
    }
    const unitPrice = { usd: price.price_usd, ars: price.price_ars }
    setPricePerUnit(unitPrice)
    setCryptoManualUsd((parsed.quantity * unitPrice.usd).toFixed(2))
    setCryptoManualArs((parsed.quantity * unitPrice.ars).toFixed(2))
  }, [amountAndTicker, assetType, cryptoPrices, isEdit])

  function handleUsdChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value
    setCryptoManualUsd(val)
    if (pricePerUnit && pricePerUnit.usd > 0) {
      const usd = Number.parseFloat(val) || 0
      setCryptoManualArs((usd * (pricePerUnit.ars / pricePerUnit.usd)).toFixed(2))
    }
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedName = name.trim()
    if (!trimmedName) {
      toast({ title: "Falta el nombre", description: "El nombre es obligatorio", variant: "destructive" })
      return
    }

    let quantity: number | null = null
    let resolvedTicker: string | null = null
    let resolvedAmountUsd = 0
    let resolvedAmountArs = 0

    if (assetType === "crypto") {
      const consolidated = amountAndTicker.trim()
      if (!consolidated) {
        toast({
          title: "Falta cantidad y ticker",
          description: "Ingresá la cantidad y el ticker (ej. 100 BTC)",
          variant: "destructive",
        })
        return
      }
      const parsed = parseAmountAndTicker(consolidated)
      if (!parsed.parsed) {
        toast({
          title: "Formato inválido",
          description: "Usá el formato cantidad + ticker (ej. 100 BTC, 0.5 ETH)",
          variant: "destructive",
        })
        return
      }
      quantity = parsed.quantity
      resolvedTicker = parsed.ticker

      const manualUsd = Number.parseFloat(cryptoManualUsd) || 0
      const manualArs = Number.parseFloat(cryptoManualArs) || 0

      if (manualUsd > 0) {
        resolvedAmountUsd = manualUsd
        resolvedAmountArs = manualArs > 0 ? manualArs : manualUsd * 40
      }
    } else if (assetType === "stocks") {
      resolvedAmountUsd = Number.parseFloat(amountUsd) || 0
      resolvedTicker = ticker.trim() ? ticker.trim().toUpperCase() : null
    } else {
      resolvedAmountUsd = Number.parseFloat(amountUsd) || 0
      resolvedAmountArs = Number.parseFloat(amountArs) || 0
    }

    const data = {
      name: trimmedName,
      amount_usd: resolvedAmountUsd,
      amount_ars: resolvedAmountArs,
      asset_type: assetType,
      platform: platform.trim() || null,
      notes: notes.trim() || null,
      account_id: accountId || null,
      quantity,
      ticker: resolvedTicker,
    }

    setIsSubmitting(true)
    try {
      const result = asset ? await updateAsset(asset.id, data) : await createAsset(data)
      if (result.success) {
        toast({
          title: isEdit ? "Activo actualizado" : "Activo creado",
          description: isEdit
            ? "El activo se actualizó correctamente"
            : "El activo se creó correctamente",
        })
        onOpenChange(false)
      } else {
        toast({
          title: "Error",
          description: result.error ?? "No se pudo guardar el activo",
          variant: "destructive",
        })
      }
    } catch (error) {
      logClientError("Error submitting asset form panel:", error)
      toast({
        title: "Error",
        description: "Ocurrió un error inesperado",
        variant: "destructive",
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle>{isEdit ? "Editar activo" : "Nuevo activo"}</SheetTitle>
          <SheetDescription>
            {isEdit
              ? "Actualizá los datos del activo."
              : "Cargá los datos del nuevo activo de la cartera."}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-5 px-4">
          {/* Nombre */}
          <div className="space-y-2">
            <Label htmlFor="asset-name">Nombre</Label>
            <Input
              id="asset-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Mi Bitcoin, Acciones AAPL, etc."
              required
            />
          </div>

          {/* Tipo de activo */}
          <div className="space-y-2">
            <Label>Tipo</Label>
            <RadioGroup
              value={assetType}
              onValueChange={(value) => setAssetType(value as AssetType)}
              className="grid-cols-2"
            >
              {ASSET_TYPE_OPTIONS.map((option) => (
                <Label
                  key={option.value}
                  htmlFor={`asset-type-${option.value}`}
                  className="flex cursor-pointer items-center gap-2 rounded-md border p-3 has-[:checked]:border-primary has-[:checked]:bg-primary/5"
                >
                  <RadioGroupItem id={`asset-type-${option.value}`} value={option.value} />
                  <span>{option.label}</span>
                </Label>
              ))}
            </RadioGroup>
          </div>

          {/* Campos condicionales por tipo */}
          {assetType === "crypto" && (
            <div className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="asset-amount-ticker">Cantidad y Ticker</Label>
                <Input
                  id="asset-amount-ticker"
                  value={amountAndTicker}
                  onChange={(event) => setAmountAndTicker(event.target.value)}
                  placeholder="Ej: 100 BTC, 0.5 ETH, 1000 USDT"
                />
                <p className="text-xs text-muted-foreground">
                  Formato: cantidad seguida de ticker (ej. 100 BTC)
                </p>
              </div>

              {pricePerUnit ? (
                <div className="space-y-3 rounded-md border bg-muted/30 px-3 py-3">
                  <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                    Cotización de mercado
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="space-y-0.5">
                      <p className="text-xs text-muted-foreground">Precio por unidad</p>
                      <p className="font-mono text-sm font-medium">
                        US${pricePerUnit.usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                      </p>
                      <p className="font-mono text-xs text-muted-foreground">
                        ${pricePerUnit.ars.toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor="crypto-manual-usd">Total USD</Label>
                      <AmountInput
                        id="crypto-manual-usd"
                        value={cryptoManualUsd}
                        onChange={handleUsdChange}
                        placeholder="0.00"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="crypto-manual-ars">Total ARS</Label>
                      <AmountInput
                        id="crypto-manual-ars"
                        value={cryptoManualArs}
                        onChange={(e) => setCryptoManualArs(e.target.value)}
                        placeholder="0.00"
                      />
                    </div>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    Editá el total en USD para recalcular ARS automáticamente.
                  </p>
                </div>
              ) : (
                <details
                  className="rounded-md border px-3 py-2"
                  open={manualOpen}
                  onToggle={(e) => setManualOpen(e.currentTarget.open)}
                >
                  <summary className="cursor-pointer select-none text-sm font-medium">
                    {isEdit ? "Valores actuales" : "Establecer valor personalizado (opcional)"}
                  </summary>
                  <div className="mt-3 space-y-4">
                    <div className="space-y-2">
                      <Label htmlFor="crypto-manual-usd">Valor Total en USD</Label>
                      <AmountInput
                        id="crypto-manual-usd"
                        value={cryptoManualUsd}
                        onChange={(e) => setCryptoManualUsd(e.target.value)}
                        placeholder="0.00"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="crypto-manual-ars">Valor Total en ARS (opcional)</Label>
                      <AmountInput
                        id="crypto-manual-ars"
                        value={cryptoManualArs}
                        onChange={(e) => setCryptoManualArs(e.target.value)}
                        placeholder="0.00"
                      />
                    </div>
                    {!isEdit && (
                      <p className="text-xs text-muted-foreground">
                        Dejá ARS en blanco para calcularlo automáticamente (USD × cotización actual).
                      </p>
                    )}
                  </div>
                </details>
              )}
            </div>
          )}

          {assetType === "stocks" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="asset-amount-usd">Monto USD</Label>
                <AmountInput
                  id="asset-amount-usd"
                  value={amountUsd}
                  onChange={(event) => setAmountUsd(event.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="asset-ticker">Ticker (opcional)</Label>
                <Input
                  id="asset-ticker"
                  value={ticker}
                  onChange={(event) => setTicker(event.target.value)}
                  placeholder="AAPL, GOOGL, etc."
                />
              </div>
            </div>
          )}

          {(assetType === "savings" || assetType === "other") && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="asset-amount-usd">Monto USD</Label>
                <AmountInput
                  id="asset-amount-usd"
                  value={amountUsd}
                  onChange={(event) => setAmountUsd(event.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="asset-amount-ars">Monto ARS</Label>
                <AmountInput
                  id="asset-amount-ars"
                  value={amountArs}
                  onChange={(event) => setAmountArs(event.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>
          )}

          {/* Sección avanzada: plataforma y notas */}
          <details className="rounded-md border px-3 py-2">
            <summary className="cursor-pointer select-none text-sm font-medium">
              Detalles adicionales
            </summary>
            <div className="mt-3 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="asset-platform">Plataforma</Label>
                <Input
                  id="asset-platform"
                  value={platform}
                  onChange={(event) => setPlatform(event.target.value)}
                  placeholder="Binance, Kraken, Broker, etc."
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="asset-notes">Notas</Label>
                <Textarea
                  id="asset-notes"
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  placeholder="Notas adicionales..."
                />
              </div>
            </div>
          </details>

          <SheetFooter className="px-0">
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              {isEdit ? "Actualizar Activo" : "Crear Activo"}
            </Button>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  )
}
