"use client"

import { useEffect, useRef, useState } from "react"
import { Loader2, Plus, RefreshCw } from "lucide-react"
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
import {
  getTrackedCryptoOptions,
  addCryptoToTracked,
} from "@/lib/actions/crypto-prices"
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

interface CandidateCoin {
  id: string
  symbol: string
  name: string
}

interface AssetFormPanelProps {
  asset?: Asset
  accountId: string
  open: boolean
  onOpenChange: (open: boolean) => void
  cryptoPrices?: CryptoPrice[]
  exchangeRates?: ExchangeRate[]
}

export function AssetFormPanel({
  asset,
  accountId,
  open,
  onOpenChange,
  cryptoPrices,
  exchangeRates,
}: AssetFormPanelProps) {
  const { toast } = useToast()
  const isEdit = Boolean(asset)

  const [isSubmitting, setIsSubmitting] = useState(false)
  const [name, setName] = useState("")
  const [assetType, setAssetType] = useState<AssetType>("crypto")
  const [platform, setPlatform] = useState("")
  const [notes, setNotes] = useState("")

  // Crypto — ticker/quantity
  const [cryptoTicker, setCryptoTicker] = useState("")
  const [cryptoQuantity, setCryptoQuantity] = useState("")

  // Crypto — rate inputs (create mode, pre-filled from live data; editable)
  const [pricePerUnit, setPricePerUnit] = useState("")
  const [arsRate, setArsRate] = useState("")

  // Crypto — direct total inputs (edit mode OR manual override in create)
  const [overrideUsd, setOverrideUsd] = useState("")
  const [overrideArs, setOverrideArs] = useState("")

  // Stocks / savings / other
  const [stocksTicker, setStocksTicker] = useState("")
  const [amountUsd, setAmountUsd] = useState("")
  const [amountArs, setAmountArs] = useState("")

  // Fresh prices fetched from DB when panel opens
  const [freshCryptoPrices, setFreshCryptoPrices] = useState<CryptoPrice[]>(cryptoPrices ?? [])
  const [freshExchangeRates, setFreshExchangeRates] = useState<ExchangeRate[]>(exchangeRates ?? [])

  // "Offer to add" feature state
  const [candidateCoin, setCandidateCoin] = useState<CandidateCoin | null>(null)
  const [searchingCoin, setSearchingCoin] = useState(false)
  const [addingCrypto, setAddingCrypto] = useState(false)
  const [syncing, setSyncing] = useState(false)

  // Ref to abort in-flight searches when ticker changes
  const searchAbortRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Fetch fresh data whenever panel opens
  useEffect(() => {
    if (!open) return
    Promise.all([getTrackedCryptoOptions(), getLatestExchangeRates()]).then(
      ([pricesResult, ratesResult]) => {
        if (pricesResult.success) setFreshCryptoPrices(pricesResult.data)
        if (ratesResult.success && ratesResult.data) setFreshExchangeRates(ratesResult.data)
      },
    )
  }, [open])

  // ---------------------------------------------------------------------------
  // Derived values (synchronous — no useEffect needed)
  // ---------------------------------------------------------------------------

  const livePrice =
    freshCryptoPrices.find(
      (p) =>
        p.symbol.toUpperCase() === cryptoTicker.trim().toUpperCase() && p.price_usd > 0,
    ) ?? null

  const isTracked = freshCryptoPrices.some(
    (p) => p.symbol.toUpperCase() === cryptoTicker.trim().toUpperCase(),
  )

  // USD→ARS crypto/blue rate from our exchange_rates table
  const cryptoArsRate =
    freshExchangeRates.find((r) => r.rate_type === "usd_crypto")?.sell_rate ?? null

  // Effective values: user inputs take priority, then live data
  const effectivePrice = parseFloat(pricePerUnit) || livePrice?.price_usd || 0
  const effectiveRate = parseFloat(arsRate) || cryptoArsRate || 0
  const qty = parseFloat(cryptoQuantity) || 0

  // Auto-computed totals (create mode only)
  const computedUsd = !isEdit && effectivePrice > 0 && qty > 0 ? qty * effectivePrice : null
  const computedArs =
    computedUsd !== null && effectiveRate > 0 ? computedUsd * effectiveRate : null

  // ---------------------------------------------------------------------------
  // Pre-fill rate fields when live data arrives (create mode only)
  // ---------------------------------------------------------------------------

  // Pre-fill pricePerUnit when live price becomes available for the entered ticker
  useEffect(() => {
    if (isEdit || !open) return
    if (livePrice) {
      setPricePerUnit((prev) => (prev ? prev : livePrice.price_usd.toString()))
    }
  }, [livePrice, isEdit, open])

  // Pre-fill arsRate once when exchange rates load (both create and edit mode)
  useEffect(() => {
    if (!open || arsRate) return
    if (cryptoArsRate) setArsRate(cryptoArsRate.toString())
  }, [cryptoArsRate, open, arsRate])

  // ---------------------------------------------------------------------------
  // Search for candidate coin when ticker is typed but not tracked
  // ---------------------------------------------------------------------------

  useEffect(() => {
    const ticker = cryptoTicker.trim()

    if (!ticker || isTracked || !open) {
      setCandidateCoin(null)
      if (searchAbortRef.current) clearTimeout(searchAbortRef.current)
      return
    }

    if (searchAbortRef.current) clearTimeout(searchAbortRef.current)

    searchAbortRef.current = setTimeout(async () => {
      setSearchingCoin(true)
      try {
        const res = await fetch(
          `/api/cotizaciones/crypto/search?query=${encodeURIComponent(ticker)}`,
        )
        const json = await res.json()
        if (json.success && Array.isArray(json.data)) {
          const exact = json.data.find(
            (c: CandidateCoin) => c.symbol.toUpperCase() === ticker.toUpperCase(),
          )
          setCandidateCoin(exact ?? null)
        }
      } catch {
        /* ignore search errors */
      } finally {
        setSearchingCoin(false)
      }
    }, 600)

    return () => {
      if (searchAbortRef.current) clearTimeout(searchAbortRef.current)
    }
  }, [cryptoTicker, isTracked, open])

  // ---------------------------------------------------------------------------
  // Reset form fields on open/close
  // ---------------------------------------------------------------------------

  useEffect(() => {
    if (!open) return

    setName(asset?.name ?? "")
    setAssetType((asset?.asset_type as AssetType | null) ?? "crypto")
    setPlatform(asset?.platform ?? "")
    setNotes(asset?.notes ?? "")
    setCandidateCoin(null)

    if (asset?.asset_type === "crypto") {
      setCryptoTicker(asset.ticker ?? "")
      setCryptoQuantity(asset.quantity != null ? String(asset.quantity) : "")
      // Edit mode: pre-fill stored amounts into override fields
      setOverrideUsd(asset.amount_usd != null ? String(asset.amount_usd) : "")
      setOverrideArs(asset.amount_ars != null ? String(asset.amount_ars) : "")
      // Rate inputs not used in edit mode
      setPricePerUnit("")
      setArsRate("")
    } else {
      setCryptoTicker("")
      setCryptoQuantity("")
      setOverrideUsd("")
      setOverrideArs("")
      setPricePerUnit("")
      setArsRate("")
    }

    if (asset?.asset_type === "stocks") {
      setStocksTicker(asset.ticker ?? "")
      setAmountUsd(asset.amount_usd != null ? String(asset.amount_usd) : "")
      setAmountArs("")
    } else if (asset?.asset_type === "savings" || asset?.asset_type === "other") {
      setAmountUsd(asset.amount_usd != null ? String(asset.amount_usd) : "")
      setAmountArs(asset.amount_ars != null ? String(asset.amount_ars) : "")
      setStocksTicker("")
    } else if (!asset) {
      setStocksTicker("")
      setAmountUsd("")
      setAmountArs("")
    }
  }, [open, asset])

  // ---------------------------------------------------------------------------
  // Handlers for create-mode cascades
  // ---------------------------------------------------------------------------

  function handleQuantityChange(val: string) {
    setCryptoQuantity(val)
    // Cascade is synchronous via derived values — no additional state needed
  }

  function handlePricePerUnitChange(val: string) {
    setPricePerUnit(val)
  }

  function handleArsRateChange(val: string) {
    setArsRate(val)
    // In edit mode, update ARS from the new rate when USD is already set
    if (isEdit) {
      const rate = parseFloat(val) || 0
      const usd = parseFloat(overrideUsd) || 0
      if (rate > 0 && usd > 0) setOverrideArs((usd * rate).toFixed(2))
    }
  }

  // Edit mode: cross-calc ARS when USD changes
  function handleOverrideUsdChange(e: React.ChangeEvent<HTMLInputElement>) {
    const val = e.target.value
    setOverrideUsd(val)
    const rate = parseFloat(arsRate) || cryptoArsRate || 0
    if (rate > 0) {
      const usd = parseFloat(val) || 0
      setOverrideArs((usd * rate).toFixed(2))
    }
  }

  // ---------------------------------------------------------------------------
  // Add untracked coin to followed list + trigger sync
  // ---------------------------------------------------------------------------

  async function handleAddToTracked() {
    if (!candidateCoin) return
    setAddingCrypto(true)
    try {
      const result = await addCryptoToTracked(
        candidateCoin.id,
        candidateCoin.symbol,
        candidateCoin.name,
      )
      if (!result.success) {
        toast({
          title: "Error",
          description: result.error ?? "No se pudo agregar la cripto",
          variant: "destructive",
        })
        return
      }

      // Trigger a forced sync so the new coin gets a price immediately
      await fetch("/api/sync/all-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      }).catch(() => null)

      // Refresh local state
      const [pricesResult, ratesResult] = await Promise.all([
        getTrackedCryptoOptions(),
        getLatestExchangeRates(),
      ])
      if (pricesResult.success) setFreshCryptoPrices(pricesResult.data)
      if (ratesResult.success && ratesResult.data) setFreshExchangeRates(ratesResult.data)

      setCandidateCoin(null)
      toast({
        title: `${candidateCoin.symbol} agregado`,
        description: "La cotización se actualizó.",
      })
    } catch (error) {
      logClientError("Error adding crypto to tracked:", error)
      toast({ title: "Error", description: "Ocurrió un error inesperado", variant: "destructive" })
    } finally {
      setAddingCrypto(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Sync from within the form (for tracked-but-unsynced coins)
  // ---------------------------------------------------------------------------

  async function handleSyncNow() {
    setSyncing(true)
    try {
      await fetch("/api/sync/all-prices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ force: true }),
      }).catch(() => null)

      const [pricesResult, ratesResult] = await Promise.all([
        getTrackedCryptoOptions(),
        getLatestExchangeRates(),
      ])
      if (pricesResult.success) setFreshCryptoPrices(pricesResult.data)
      if (ratesResult.success && ratesResult.data) setFreshExchangeRates(ratesResult.data)
    } catch (error) {
      logClientError("Error syncing prices from form:", error)
    } finally {
      setSyncing(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Submit
  // ---------------------------------------------------------------------------

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    const trimmedName = name.trim()
    if (!trimmedName) {
      toast({
        title: "Falta el nombre",
        description: "El nombre es obligatorio",
        variant: "destructive",
      })
      return
    }

    let quantity: number | null = null
    let resolvedTicker: string | null = null
    let resolvedAmountUsd = 0
    let resolvedAmountArs = 0

    if (assetType === "crypto") {
      if (!cryptoTicker.trim()) {
        toast({
          title: "Falta el ticker",
          description: "Ingresá el símbolo de la moneda (ej. BTC)",
          variant: "destructive",
        })
        return
      }
      resolvedTicker = cryptoTicker.trim().toUpperCase()
      quantity = qty > 0 ? qty : null

      if (isEdit) {
        resolvedAmountUsd = parseFloat(overrideUsd) || 0
        resolvedAmountArs = parseFloat(overrideArs) || 0
      } else {
        // Use computed values; fall back to 0 (server may auto-calc from crypto_prices)
        resolvedAmountUsd = computedUsd ?? 0
        resolvedAmountArs = computedArs ?? 0
      }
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
      toast({ title: "Error", description: "Ocurrió un error inesperado", variant: "destructive" })
    } finally {
      setIsSubmitting(false)
    }
  }

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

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

          {/* ------------------------------------------------------------------ */}
          {/* Crypto                                                              */}
          {/* ------------------------------------------------------------------ */}
          {assetType === "crypto" && (
            <div className="space-y-3">

              {/* Ticker + Cantidad */}
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-2">
                  <Label htmlFor="crypto-ticker">Ticker</Label>
                  <Input
                    id="crypto-ticker"
                    value={cryptoTicker}
                    onChange={(e) => setCryptoTicker(e.target.value.toUpperCase())}
                    placeholder="BTC"
                    readOnly={isEdit}
                    className={isEdit ? "opacity-60" : ""}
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
                    onChange={(e) => handleQuantityChange(e.target.value)}
                    placeholder="0.00"
                  />
                </div>
              </div>

              {/* Chip: ticker found in live data */}
              {livePrice && (
                <div className="flex items-center gap-1.5 rounded-md bg-muted/50 px-3 py-1.5 text-xs text-muted-foreground">
                  <RefreshCw className="h-3 w-3 shrink-0" />
                  <span className="font-mono">
                    1 {livePrice.symbol} ={" "}
                    US${livePrice.price_usd.toLocaleString("en-US", {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 6,
                    })}
                  </span>
                </div>
              )}

              {/* Chip: tracked but not yet synced — offer in-form sync */}
              {!livePrice && isTracked && cryptoTicker && (
                <div className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-800 dark:bg-amber-950/30">
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    {cryptoTicker} está en seguimiento pero sin cotización. Ingresá el precio
                    manualmente o sincronizá.
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="shrink-0 border-amber-300 text-xs"
                    onClick={handleSyncNow}
                    disabled={syncing}
                  >
                    {syncing ? (
                      <Loader2 className="h-3 w-3 animate-spin" />
                    ) : (
                      <RefreshCw className="h-3 w-3" />
                    )}
                    <span className="ml-1">Sincronizar</span>
                  </Button>
                </div>
              )}

              {/* Chip: offer to add untracked coin */}
              {!isTracked && cryptoTicker && (
                <div className="flex items-center justify-between gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 dark:border-amber-800 dark:bg-amber-950/30">
                  <p className="text-xs text-amber-800 dark:text-amber-300">
                    {searchingCoin ? (
                      <span className="flex items-center gap-1.5">
                        <Loader2 className="h-3 w-3 animate-spin" />
                        Buscando {cryptoTicker}...
                      </span>
                    ) : candidateCoin ? (
                      <>
                        <strong>{candidateCoin.name}</strong> no está en tu lista de seguimiento.
                      </>
                    ) : (
                      <>{cryptoTicker} no está en tu lista de seguimiento.</>
                    )}
                  </p>
                  {candidateCoin && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="shrink-0 border-amber-300 text-xs"
                      onClick={handleAddToTracked}
                      disabled={addingCrypto}
                    >
                      {addingCrypto ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Plus className="h-3 w-3" />
                      )}
                      <span className="ml-1">Agregar</span>
                    </Button>
                  )}
                </div>
              )}

              {/* ---- CREATE MODE: price/rate inputs + computed totals ---- */}
              {!isEdit && (
                <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="price-per-unit" className="text-xs">
                        Precio por unidad (USD)
                      </Label>
                      <AmountInput
                        id="price-per-unit"
                        value={pricePerUnit}
                        onChange={(e) => handlePricePerUnitChange(e.target.value)}
                        placeholder={livePrice ? livePrice.price_usd.toFixed(4) : "0.00"}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="ars-rate" className="text-xs">
                        Tasa USD/ARS
                      </Label>
                      <AmountInput
                        id="ars-rate"
                        value={arsRate}
                        onChange={(e) => handleArsRateChange(e.target.value)}
                        placeholder={cryptoArsRate ? cryptoArsRate.toFixed(0) : "0"}
                      />
                    </div>
                  </div>

                  {/* Computed totals */}
                  <div className="grid grid-cols-2 gap-3 rounded-md border bg-muted/30 p-3">
                    <div>
                      <p className="text-xs text-muted-foreground">Total USD</p>
                      <p className="privacy-sensitive font-mono text-sm font-semibold">
                        {computedUsd !== null
                          ? `US$${computedUsd.toLocaleString("en-US", {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}`
                          : "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-muted-foreground">Total ARS</p>
                      <p className="privacy-sensitive font-mono text-sm font-semibold">
                        {computedArs !== null
                          ? `$${computedArs.toLocaleString("es-AR", {
                              minimumFractionDigits: 0,
                              maximumFractionDigits: 0,
                            })}`
                          : "—"}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* ---- EDIT MODE: direct amount inputs + editable rate ---- */}
              {isEdit && (
                <div className="space-y-3">
                  {/* Tasa USD/ARS — visible and editable in edit mode too */}
                  <div className="space-y-1.5">
                    <Label htmlFor="ars-rate-edit" className="text-xs">
                      Tasa USD/ARS
                    </Label>
                    <AmountInput
                      id="ars-rate-edit"
                      value={arsRate}
                      onChange={(e) => handleArsRateChange(e.target.value)}
                      placeholder={cryptoArsRate ? cryptoArsRate.toFixed(0) : "0"}
                    />
                    {cryptoArsRate && !arsRate && (
                      <p className="text-[11px] text-muted-foreground">
                        Tasa vigente: ${cryptoArsRate.toLocaleString("es-AR", { maximumFractionDigits: 0 })} ARS/USD
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="override-usd" className="text-xs">
                        Total USD
                      </Label>
                      <AmountInput
                        id="override-usd"
                        value={overrideUsd}
                        onChange={handleOverrideUsdChange}
                        placeholder="0.00"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="override-ars" className="text-xs">
                        Total ARS
                      </Label>
                      <AmountInput
                        id="override-ars"
                        value={overrideArs}
                        onChange={(e) => setOverrideArs(e.target.value)}
                        placeholder="0"
                      />
                    </div>
                  </div>
                  <p className="text-[11px] text-muted-foreground">
                    Editá Total USD para recalcular ARS usando la tasa.
                  </p>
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
            <summary className="cursor-pointer select-none text-sm font-medium">
              Detalles adicionales
            </summary>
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
