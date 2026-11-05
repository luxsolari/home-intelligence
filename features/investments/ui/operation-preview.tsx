"use client"

import useSWR from "swr"
import { useEffect, useId, useState } from "react"
import { getInvestmentQuote } from "@/features/investments/actions/positions"
import { getTrackedCryptoOptions } from "@/features/market/actions"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/selections"
import { Input, Label } from "@/components/ui/form-basics"
import { formatDateTimeInTZ } from "@/lib/date-utils"
import { useTimezone } from "@/components/providers/preferences"
import { AmountInput } from "@/components/financial/money-inputs"
import { estimateQuotedAmount, resolveAssetMovementDraft, type AssetMovementDraft } from "@/features/investments/rules"
import type { Asset, InvestmentRates, LiveUnitPrice } from "@/lib/types"
import { fmtArs, fmtUsd, RATE_LABELS, type RateKey } from "./constants"

type QuoteInput = Pick<Asset, "type" | "name" | "ticker" | "coin_id" | "current_unit_price_ars" | "current_unit_price_usd">

const emptyMovementDraft: AssetMovementDraft = { quantity: "", amount: "", currency: null, lastEdited: "amount", independent: false }

export function OperationRateSelect({ rates, value, onChange }: { rates: InvestmentRates; value: RateKey; onChange: (key: RateKey) => void }) {
  const id = useId()
  return <div className="space-y-2">
    <Label htmlFor={id} className="text-xs">Cotización ARS/USD de la operación</Label>
    <Select value={value} onValueChange={(key) => onChange(key as RateKey)}>
      <SelectTrigger id={id}><SelectValue /></SelectTrigger>
      <SelectContent>{(["crypto", "oficial", "mep"] as RateKey[]).map((key) => <SelectItem key={key} value={key} disabled={!(rates[key] > 0)}>{RATE_LABELS[key]} · {fmtArs(rates[key])} por USD</SelectItem>)}</SelectContent>
    </Select>
    {rates.references?.[value] && <QuoteReference label={rates.references[value].label} quote={{ recordedAt: rates.references[value].recordedAt }} />}
  </div>
}

export function useAssetMovementDraft(quote: LiveUnitPrice | null, rate?: number, initial: Partial<AssetMovementDraft> = {}) {
  const [draft, setDraft] = useState<AssetMovementDraft>(() => ({ ...emptyMovementDraft, ...initial }))
  const values = resolveAssetMovementDraft(draft, quote, rate)
  function edit(field: "quantity" | "amount", value: string) {
    const enteredBothWithoutQuote = values.unitPrice == null && Boolean(field === "quantity" ? values.amount.trim() : values.quantity.trim())
    setDraft((previous) => ({ ...previous, ...values, [field]: value, lastEdited: field, independent: previous.independent || enteredBothWithoutQuote }))
  }
  return {
    ...values,
    independent: draft.independent,
    setQuantity: (value: string) => edit("quantity", value),
    setAmount: (value: string) => edit("amount", value),
    setCurrency: (currency: "ARS" | "USD") => setDraft((previous) => ({ ...previous, ...values, currency })),
    keepActualValues: () => setDraft((previous) => ({ ...previous, ...values, independent: true })),
    useAutomaticValues: () => setDraft((previous) => ({ ...previous, ...values, independent: false })),
    toggleIndependent: () => setDraft((previous) => ({ ...previous, ...values, independent: !previous.independent })),
    reset: () => setDraft({ ...emptyMovementDraft, ...initial }),
  }
}

export function AssetMovementFields({ draft, quoteLoading, ticker, available, historical = false, unavailable = false, amountLabel = "Monto de la operación", quantityLabel, showQuantity = true, showAmount = true, quote, quantityFirst = false }: {
  draft: ReturnType<typeof useAssetMovementDraft>
  quoteLoading: boolean
  ticker: string | null
  available?: number
  historical?: boolean
  unavailable?: boolean
  amountLabel?: string
  quantityLabel?: string
  showQuantity?: boolean
  showAmount?: boolean
  quote?: LiveUnitPrice | null
  quantityFirst?: boolean
}) {
  const id = useId()
  const overAvailable = available != null && Number(draft.quantity) > available + 1e-9
  const amountFields = showAmount && (
    <div className="grid grid-cols-[minmax(0,1fr)_6rem] gap-3">
      <div className="space-y-2">
        <Label htmlFor={`${id}-amount`} className="text-xs">{amountLabel}</Label>
        <AmountInput id={`${id}-amount`} required value={draft.amount} onChange={(event) => draft.setAmount(event.target.value)} />
      </div>
      <div className="space-y-2">
        <Label htmlFor={`${id}-currency`} className="text-xs">Moneda</Label>
        <Select value={draft.currency} onValueChange={(currency) => draft.setCurrency(currency as "ARS" | "USD")}>
          <SelectTrigger id={`${id}-currency`}><SelectValue /></SelectTrigger>
          <SelectContent><SelectItem value="USD">USD</SelectItem><SelectItem value="ARS">ARS</SelectItem></SelectContent>
        </Select>
      </div>
    </div>
  )
  const quantityFields = showQuantity && <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label htmlFor={`${id}-quantity`} className="text-xs">{quantityLabel ?? `Cantidad de ${ticker ?? "unidades"}`}</Label>
        {available != null && <button type="button" className="text-xs underline" onClick={() => draft.setQuantity(String(available))}>Usar todo</button>}
      </div>
      <Input id={`${id}-quantity`} type="number" step="0.00000001" min="0.00000001" required value={draft.quantity} onChange={(event) => draft.setQuantity(event.target.value)} aria-invalid={overAvailable || undefined} />
      {overAvailable && <p className="text-xs text-destructive">Supera la cantidad disponible del activo.</p>}
    </div>
  return <div className="space-y-3">
    {quantityFirst ? quantityFields : amountFields}
    {quantityFirst ? amountFields : quantityFields}
    {showAmount && <div className="space-y-2 text-[11px] text-muted-foreground">
      <p>{unavailable ? "Estos son los valores de tu borrador sin registrar." : historical ? "Ingresá el monto y las unidades reales de esa fecha. No usamos la cotización de hoy para una operación anterior." : quoteLoading ? "Buscando cotización…" : draft.unitPrice == null ? "Sin cotización disponible. Ingresá el monto y las unidades reales." : draft.independent ? "Monto y unidades independientes: usá los valores reales de la operación." : "Ingresá el monto o las unidades; el otro valor se calcula con la cotización disponible."}</p>
      {!unavailable && draft.unitPrice != null && <>
        <p className="privacy-sensitive font-mono">1 {ticker ?? "unidad"} = {draft.unitPrice.toLocaleString("es-AR", { maximumFractionDigits: 8 })} {draft.currency}</p>
        <button type="button" className="underline" onClick={draft.toggleIndependent}>{draft.independent ? "Volver al cálculo automático" : "Ajustar monto y unidades por separado"}</button>
      </>}
      {!unavailable && !historical && quote && <QuoteReference quote={quote} />}
      {!unavailable && <p>Se registran el monto y las unidades que ves, sin volver a cotizar al guardar.</p>}
    </div>}
  </div>
}

export function TrackedCryptoSelect({ enabled, selected, onSelect, excludeCoinId, label = "Criptos en seguimiento", additionalCoins = [] }: {
  enabled: boolean
  selected?: string | null
  excludeCoinId?: string | null
  label?: string
  additionalCoins?: Array<{ id: string; symbol: string; name: string }>
  onSelect: (coin: { id: string; symbol: string; name: string }) => void
}) {
  const id = useId()
  const { data, error, isLoading } = useSWR(enabled ? "tracked-crypto-options" : null, getTrackedCryptoOptions, { revalidateOnFocus: true })
  const options = new Map<string, { coin_id: string; symbol: string; name: string }>((data?.data ?? []).map((coin) => [coin.coin_id, coin]))
  for (const coin of additionalCoins) if (!options.has(coin.id)) options.set(coin.id, { coin_id: coin.id, symbol: coin.symbol, name: coin.name })
  const coins = [...options.values()].filter((coin) => coin.coin_id !== excludeCoinId)
  return <div className="space-y-2">
    <Label htmlFor={id} className="text-xs">{label}</Label>
    <Select value={coins.some((coin) => coin.coin_id === selected) ? selected! : ""} onValueChange={(id) => {
      const coin = coins.find((item) => item.coin_id === id)
      if (coin) onSelect({ id: coin.coin_id, symbol: coin.symbol, name: coin.name })
    }}>
      <SelectTrigger id={id}><SelectValue placeholder={isLoading ? "Cargando criptos…" : "Elegí una cripto o buscá otra abajo"} /></SelectTrigger>
      <SelectContent>{coins.map((coin) => <SelectItem key={coin.coin_id} value={coin.coin_id}>{coin.symbol} · {coin.name}</SelectItem>)}</SelectContent>
    </Select>
    {data && !data.success && <p className="text-xs text-destructive">{data.error}</p>}
    {error && <p className="text-xs text-destructive">No se pudieron cargar las criptos en seguimiento.</p>}
  </div>
}

export function useQuotedAmount(quantity: string, currency: "ARS" | "USD", quote: LiveUnitPrice | null, rate?: number, precision = 2) {
  const [manual, setManual] = useState<string | null>(null)
  const converted = quantity.trim() ? estimateQuotedAmount(Number(quantity), currency, quote, rate) : null
  const automatic = converted != null ? converted.toFixed(precision) : ""
  return { value: manual ?? automatic, setValue: (value: string) => setManual(value), reset: () => setManual(null), isManual: manual !== null, automatic }
}

export function QuoteReference({ quote, label }: { quote: Pick<LiveUnitPrice, "source" | "recordedAt">; label?: string }) {
  const timezone = useTimezone()
  const [now, setNow] = useState<number | null>(null)
  useEffect(() => {
    const update = () => setNow(Date.now())
    update()
    const timer = window.setInterval(update, 60000)
    return () => window.clearInterval(timer)
  }, [])
  const recorded = quote.recordedAt ? Date.parse(quote.recordedAt) : NaN
  const validTime = Number.isFinite(recorded)
  const old = validTime && now != null && now - recorded > 30 * 60000
  const labels = { saved_crypto: "Cotización cripto guardada", saved_market: "Cotización de mercado guardada", manual: "Precio de referencia manual", coingecko: "CoinGecko (puede estar en caché)" }
  const description = [label, quote.source ? labels[quote.source] : null].filter(Boolean).join(" · ") || "Precio de referencia"
  return <p className="text-[11px] text-muted-foreground" role="note">
    {description} · {validTime ? formatDateTimeInTZ(new Date(recorded), timezone) : "sin fecha de actualización disponible"}.
    {old && " Tiene más de 30 minutos."} Es una estimación, no el precio de ejecución.
  </p>
}

export function QuoteAmountHint({ amount, loading = false }: { amount: ReturnType<typeof useQuotedAmount>; loading?: boolean }) {
  return <div className="flex flex-wrap justify-between gap-2 text-[11px] text-muted-foreground">
    <span>{loading ? "Buscando cotización…" : amount.isManual ? "Monto manual" : amount.automatic ? "Calculado con la cotización actual. Ajustalo si el precio real fue distinto." : "Sin cotización disponible. Ingresá el monto real."}</span>
    {amount.isManual && amount.automatic && <button type="button" className="underline" onClick={amount.reset}>Usar cotización</button>}
  </div>
}

export function useInvestmentQuote(asset: QuoteInput, enabled: boolean, initial: LiveUnitPrice | null = null) {
  const { type, name, ticker, coin_id, current_unit_price_ars, current_unit_price_usd } = asset
  const { data, isLoading } = useSWR(
    enabled && !initial && (coin_id || ticker || current_unit_price_ars || current_unit_price_usd || type === "fci" && name) ? ["investment-quote", type, type === "fci" ? name : "", ticker, coin_id, current_unit_price_ars, current_unit_price_usd] as const : null,
    ([, type, name, ticker, coin_id, current_unit_price_ars, current_unit_price_usd]) => getInvestmentQuote({ type, name, ticker, coin_id, current_unit_price_ars, current_unit_price_usd }),
    { revalidateOnFocus: false, shouldRetryOnError: false },
  )
  return { quote: initial ?? data ?? null, isLoading }
}

export function OperationPreview({ quantity, delta, ticker, cash, cashDelta, currency = "USD", cashLabel = "Efectivo", costArs, costUsd }: {
  quantity?: number | null
  delta?: number
  ticker?: string | null
  cash?: number | null
  cashDelta?: number
  currency?: "ARS" | "USD"
  cashLabel?: string
  costArs?: number
  costUsd?: number
}) {
  const format = currency === "ARS" ? fmtArs : fmtUsd
  return (
    <div className="privacy-sensitive space-y-1 border bg-muted/30 p-3 text-xs" aria-live="polite">
      {quantity != null && <p>Posición: <span className="font-mono">{quantity.toLocaleString("es-AR", { maximumFractionDigits: 8 })} → {(quantity + (delta ?? 0)).toLocaleString("es-AR", { maximumFractionDigits: 8 })} {ticker ?? "unidades"}</span></p>}
      {cash != null && <p>{cashLabel} ({currency}): <span className="font-mono">{format(cash)} → {format(cash + (cashDelta ?? 0))}</span></p>}
      {costArs != null && costUsd != null && <p>Costo base restante: <span className="font-mono">{fmtArs(costArs)} + {fmtUsd(costUsd)}</span></p>}
    </div>
  )
}
