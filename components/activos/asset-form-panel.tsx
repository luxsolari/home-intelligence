"use client"

import { useEffect, useState } from "react"
import { Loader2, RefreshCw } from "lucide-react"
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
import { createAsset, updateAsset } from "@/lib/actions/assets"
import { getTrackedCryptoOptions } from "@/lib/actions/crypto-prices"
import { getLatestExchangeRates } from "@/lib/actions/exchange-rates"
import { logClientError } from "@/lib/server-error-utils"
import { useToast } from "@/hooks/use-toast"
import type { Asset, CryptoPrice, ExchangeRate } from "@/lib/types"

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
  exchangeRates?: ExchangeRate[]
}

export function AssetFormPanel({ asset, accountId, open, onOpenChange, cryptoPrices, exchangeRates }: AssetFormPanelProps) {
  const { toast } = useToast()
  const isEdit = Boolean(asset)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [name, setName] = useState("")
  const [assetType, setAssetType] = useState<AssetType>("crypto")
  const [platform, setPlatform] = useState("")
  const [notes, setNotes] = useState("")

  // Crypto
  const [cryptoTicker, setCryptoTicker] = useState("")
  const [cryptoQuantity, setCryptoQuantity] = useState("")
  const [overrideUsd, setOverrideUsd] = useState("")
  const [overrideArs, setOverrideArs] = useState("")
  const [showOverride, setShowOverride] = useState(false)

  // Stocks / savings / other
  const [stocksTicker, setStocksTicker] = useState("")
  const [amountUsd, setAmountUsd] = useState("")
  const [amountArs, setAmountArs] = useState("")

  // Fresh prices fetched from DB when the panel opens (so stale server props don't block newly-synced coins)
  const [freshCryptoPrices, setFreshCryptoPrices] = useState<CryptoPrice[]>(cryptoPrices ?? [])
  const [freshExchangeRates, setFreshExchangeRates] = useState<ExchangeRate[]>(exchangeRates ?? [])

  useEffect(() => {
    if (!open) return
    Promise.all([getTrackedCryptoOptions(), getLatestExchangeRates()]).then(([pricesResult, ratesResult]) => {
      if (pricesResult.success) setFreshCryptoPrices(pricesResult.data)
      if (ratesResult.success && ratesResult.data) setFreshExchangeRates(ratesResult.data)
    })
  }, [open])

  // Derived — live price lookup (always up-to-date, no useEffect needed)
  const livePrice = freshCryptoPrices.find(
    (p) => p.symbol.toUpperCase() === cryptoTicker.trim().toUpperCase() && p.price_usd > 0,
  ) ?? null
  // Tracked but not yet synced (price_usd = 0)
  const trackedNoPrice = !livePrice && freshCryptoPrices.some(
    (p) => p.symbol.toUpperCase() === cryptoTicker.trim().toUpperCase(),
  )
  // Use our own crypto exchange rate (not CoinGecko's ARS, which uses the official rate)
  const cryptoArsRate = freshExchangeRates.find((r) => r.rate_type === "usd_crypto")?.sell_rate ?? null
  const qty = parseFloat(cryptoQuantity) || 0
  const computedUsd = !isEdit && livePrice && qty > 0 ? qty * livePrice.price_usd : null
  const computedArs = !isEdit && computedUsd !== null && cryptoArsRate
    ? computedUsd * cryptoArsRate
    : null

  useEffect(() => {
    if (!open) return
    setName(asset?.name ?? "")
    setAssetType((asset?.asset_type as AssetType | null) ?? "crypto")
    setPlatform(asset?.platform ?? "")
    setNotes(asset?.notes ?? "")

    if (asset?.asset_type === "crypto") {
      setCryptoTicker(asset.ticker ?? "")
      setCryptoQuantity(asset.quantity != null ? String(asset.quantity) : "")
      const hasAmounts = (asset.amount_usd ?? 0) > 0
      setOverrideUsd(hasAmounts ? String(asset.amount_usd) : "")
      setOverrideArs(hasAmounts && (asset.amount_ars ?? 0) > 0 ? String(asset.amount_ars) : "")
      setShowOverride(hasAmounts)
    } else {
      setCryptoTicker("")
      setCryptoQuantity("")
      setOverrideUsd("")
      setOverrideArs("")
      setShowOverride(false)
    }

    if (asset?.asset_type === "stocks") {
      setStocksTicker(asset.ticker ?? "")
      setAmountUsd(asset.amount_usd != null ? String(asset.amount_usd) : "")
    } else if (asset?.asset_type === "savings" || asset?.asset_type === "other") {
      setAmountUsd(asset.amount_usd != null ? String(asset.amount_usd) : "")
      setAmountArs(asset.amount_ars != null ? String(asset.amount_ars) : "")
    } else if (!asset) {
      setStocksTicker("")
      setAmountUsd("")
      setAmountArs("")
    }
  }, [open, asset])

  function handleOverrideUsdChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value
    setOverrideUsd(val)
    if (cryptoArsRate && cryptoArsRate > 0) {
      const usd = parseFloat(val) || 0
      setOverrideArs((usd * cryptoArsRate).toFixed(2))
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
      if (!cryptoTicker.trim()) {
        toast({ title: "Falta el ticker", description: "Ingresá el símbolo de la moneda (ej. BTC)", variant: "destructive" })
        return
      }
      resolvedTicker = cryptoTicker.trim().toUpperCase()
      quantity = qty > 0 ? qty : null

      const hasOverride = showOverride && parseFloat(overrideUsd) > 0
      if (hasOverride) {
        resolvedAmountUsd = parseFloat(overrideUsd)
        resolvedAmountArs = parseFloat(overrideArs) || 0
      } else if (computedUsd !== null) {
        resolvedAmountUsd = computedUsd
        resolvedAmountArs = computedArs ?? 0
      }
      // If neither, leave at 0 — server will auto-calculate from crypto_prices
    } else if (assetType === "stocks") {
      resolvedAmountUsd = parseFloat(amountUsd) || 0
      resolvedTicker = stocksTicker.trim() ? stocksTicker.trim().toUpperCase() : null
    } else {
      resolvedAmountUsd = parseFloat(amountUsd) || 0
      resolvedAmountArs = parseFloat(amountArs) || 0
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
          description: isEdit ? "El activo se actualizó correctamente" : "El activo se creó correctamente",
        })
        onOpenChange(false)
      } else {
        toast({ title: "Error", description: result.error ?? "No se pudo guardar el activo", variant: "destructive" })
      }
    } catch (error) {
      logClientError("Error submitting asset form panel:", error)
      toast({ title: "Error", description: "Ocurrió un error inesperado", variant: "destructive" })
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
            {isEdit ? "Actualizá los datos del activo." : "Cargá los datos del nuevo activo de la cartera."}
          </SheetDescription>
        </SheetHeader>

        <form onSubmit={handleSubmit} className="flex flex-1 flex-col gap-5 px-4">
          {/* Nombre */}
          <div className="space-y-2">
            <Label htmlFor="asset-name">Nombre</Label>
            <Input
              id="asset-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Mi Bitcoin, Acciones AAPL, etc."
              required
            />
          </div>

          {/* Tipo */}
          <div className="space-y-2">
            <Label>Tipo</Label>
            <RadioGroup
              value={assetType}
              onValueChange={(v) => setAssetType(v as AssetType)}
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

          {/* Crypto */}
          {assetType === "crypto" && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="crypto-ticker">Ticker</Label>
                  <Input
                    id="crypto-ticker"
                    value={cryptoTicker}
                    onChange={(e) => setCryptoTicker(e.target.value.toUpperCase())}
                    placeholder="BTC"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="crypto-qty">Cantidad</Label>
                  <Input
                    id="crypto-qty"
                    type="number"
                    step="any"
                    min="0"
                    value={cryptoQuantity}
                    onChange={(e) => setCryptoQuantity(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              </div>

              {/* Precio de mercado de referencia */}
              {livePrice && (
                <div className="flex items-center gap-1.5 rounded-md bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
                  <RefreshCw className="h-3 w-3 shrink-0" />
                  <span className="font-mono">
                    1 {livePrice.symbol} = US${livePrice.price_usd.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 4 })}
                    {cryptoArsRate ? ` / $${(livePrice.price_usd * cryptoArsRate).toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })} ARS` : ""}
                  </span>
                </div>
              )}

              {/* Ticker rastreado pero sin precio sincronizado */}
              {trackedNoPrice && cryptoTicker && (
                <p className="text-xs text-amber-600 dark:text-amber-400">
                  Sin cotización para {cryptoTicker}. Sincronizá desde{" "}
                  <a href="/cotizaciones" className="underline">Cotizaciones</a>{" "}
                  o ingresá el valor manualmente.
                </p>
              )}

              {/* Modo creación: valores calculados + override opcional */}
              {!isEdit && computedUsd !== null ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3 rounded-md border bg-muted/30 p-3">
                    <div>
                      <p className="text-xs text-muted-foreground">Total USD</p>
                      <p className="privacy-sensitive font-mono text-sm font-semibold">
                        US${computedUsd.toFixed(2)}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Total ARS</p>
                      <p className="privacy-sensitive font-mono text-sm font-semibold">
                        {computedArs !== null
                          ? `$${computedArs.toLocaleString("es-AR", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`
                          : "—"}
                      </p>
                    </div>
                  </div>

                  <details
                    className="rounded-md border px-3 py-2"
                    open={showOverride}
                    onToggle={(e) => setShowOverride(e.currentTarget.open)}
                  >
                    <summary className="cursor-pointer select-none text-sm">Personalizar valores</summary>
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <div className="space-y-2">
                        <Label htmlFor="override-usd">Total USD</Label>
                        <AmountInput
                          id="override-usd"
                          value={overrideUsd}
                          onChange={handleOverrideUsdChange}
                          placeholder={computedUsd.toFixed(2)}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="override-ars">Total ARS</Label>
                        <AmountInput
                          id="override-ars"
                          value={overrideArs}
                          onChange={(e) => setOverrideArs(e.target.value)}
                          placeholder={computedArs !== null ? computedArs.toFixed(0) : "0"}
                        />
                      </div>
                    </div>
                    <p className="mt-2 text-xs text-muted-foreground">
                      Editá USD para recalcular ARS automáticamente.
                    </p>
                  </details>
                </div>
              ) : (
                /* Modo edición o sin precio en DB: campos manuales directos */
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label htmlFor="override-usd">Total USD</Label>
                    <AmountInput
                      id="override-usd"
                      value={overrideUsd}
                      onChange={handleOverrideUsdChange}
                      placeholder="0.00"
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="override-ars">Total ARS</Label>
                    <AmountInput
                      id="override-ars"
                      value={overrideArs}
                      onChange={(e) => setOverrideArs(e.target.value)}
                      placeholder="0.00"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Stocks */}
          {assetType === "stocks" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="asset-amount-usd">Monto USD</Label>
                <AmountInput
                  id="asset-amount-usd"
                  value={amountUsd}
                  onChange={(e) => setAmountUsd(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="asset-stocks-ticker">Ticker (opcional)</Label>
                <Input
                  id="asset-stocks-ticker"
                  value={stocksTicker}
                  onChange={(e) => setStocksTicker(e.target.value)}
                  placeholder="AAPL, GOOGL, etc."
                />
              </div>
            </div>
          )}

          {/* Savings / Other */}
          {(assetType === "savings" || assetType === "other") && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="asset-amount-usd">Monto USD</Label>
                <AmountInput
                  id="asset-amount-usd"
                  value={amountUsd}
                  onChange={(e) => setAmountUsd(e.target.value)}
                  placeholder="0.00"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="asset-amount-ars">Monto ARS</Label>
                <AmountInput
                  id="asset-amount-ars"
                  value={amountArs}
                  onChange={(e) => setAmountArs(e.target.value)}
                  placeholder="0.00"
                />
              </div>
            </div>
          )}

          {/* Detalles adicionales */}
          <details className="rounded-md border px-3 py-2">
            <summary className="cursor-pointer select-none text-sm font-medium">Detalles adicionales</summary>
            <div className="mt-3 space-y-4">
              <div className="space-y-2">
                <Label htmlFor="asset-platform">Plataforma</Label>
                <Input
                  id="asset-platform"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value)}
                  placeholder="Binance, Kraken, Broker, etc."
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="asset-notes">Notas</Label>
                <Textarea
                  id="asset-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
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
