import type { AssetType, DualInvestmentDirection, ExchangeRate, InvestmentRates, LiveUnitPrice } from "@/lib/types"


export const QUANTITY_ASSET_TYPES: AssetType[] = ["crypto", "stock", "cedear", "fci", "bond"]


export interface UnitPriceCandidates {
  cryptoPriceUsd?: number | null
  marketPriceArs?: number | null
  manualUnitPriceUsd?: number | null
  manualUnitPriceArs?: number | null
}


export interface MovementAmount {
  currency: "ARS" | "USD"
  amount: number
}

/** Zero or negative quotes are unavailable; valuation can fall back to cost. */
function positive(value: number | null | undefined): number | null {
  return value != null && value > 0 ? value : null
}

/**
 * Crypto uses only synced USD. Listed assets prefer market ARS, then manual
 * USD/ARS; physical assets use declared value instead of a unit price.
 */
export function resolveAssetUnitPrice(
  type: AssetType,
  candidates: UnitPriceCandidates,
): LiveUnitPrice | null {
  if (type === "crypto") {
    const usd = positive(candidates.cryptoPriceUsd)
    return usd != null ? { currency: "USD", price: usd } : null
  }

  if (!QUANTITY_ASSET_TYPES.includes(type)) return null

  const marketArs = positive(candidates.marketPriceArs)
  if (marketArs != null) return { currency: "ARS", price: marketArs }

  const manualUsd = positive(candidates.manualUnitPriceUsd)
  if (manualUsd != null) return { currency: "USD", price: manualUsd }

  const manualArs = positive(candidates.manualUnitPriceArs)
  if (manualArs != null) return { currency: "ARS", price: manualArs }

  return null
}

/** Manual amount wins; otherwise use quantity × quote price in its native currency.
 * Missing prices return null. Mixed-currency P&L is normalized on read. */
export function resolveMovementAmount(
  quantity: number,
  livePrice: LiveUnitPrice | null,
  override?: MovementAmount | null,
): MovementAmount | null {
  if (override) return override
  if (!livePrice) return null
  return { currency: livePrice.currency, amount: quantity * livePrice.price }
}


export interface DualInvestmentPrices {
  sourceUnitPriceUsd?: number | null
  counterUnitPriceUsd?: number | null
}


export interface DualInvestmentValuationInput {
  direction: DualInvestmentDirection
  principalQuantity: number
  strikePrice: number
  principalCostBasisArs: number
  principalCostBasisUsd: number
}

/**
 * sell_high caps the locked asset at its strike. buy_low quotes the counterasset:
 * scale principal by min(1, counterSpot / strike), never by the strike itself.
 * Missing source price falls back to cost; missing counterprice leaves principal
 * at its own spot.
 */
export function resolveDualInvestmentLockedValue(
  di: DualInvestmentValuationInput,
  prices: DualInvestmentPrices,
): { value_ars: number; value_usd: number } {
  const sourcePrice = positive(prices.sourceUnitPriceUsd)
  if (sourcePrice == null) {
    return { value_ars: di.principalCostBasisArs, value_usd: di.principalCostBasisUsd }
  }

  const principalValueUsd = sourcePrice * di.principalQuantity
  const strike = positive(di.strikePrice)
  if (strike == null) return { value_ars: 0, value_usd: principalValueUsd }

  if (di.direction === "sell_high") {
    return { value_ars: 0, value_usd: Math.min(sourcePrice, strike) * di.principalQuantity }
  }

  const counterPrice = positive(prices.counterUnitPriceUsd)
  if (counterPrice == null) return { value_ars: 0, value_usd: principalValueUsd }

  return { value_ars: 0, value_usd: principalValueUsd * Math.min(1, counterPrice / strike) }
}

type RateRow = Pick<ExchangeRate, "rate_type" | "buy_rate" | "sell_rate">

/** Newest rows first; both required USD rates must be valid. */
export function resolveInvestmentRates(rows: RateRow[]): InvestmentRates | null {
  const latest = new Map<string, RateRow>()
  for (const row of rows) {
    if (!latest.has(row.rate_type)) latest.set(row.rate_type, row)
  }

  const pick = (type: string) => {
    const row = latest.get(type)
    const value = Number(row?.sell_rate ?? row?.buy_rate ?? NaN)
    return Number.isFinite(value) && value > 0 ? value : null
  }
  const oficial = pick("usd_oficial")
  const crypto = pick("usd_crypto")
  if (oficial === null || crypto === null) return null

  return { oficial, crypto, mep: pick("usd_mep") ?? oficial }
}


export type RateKey = "crypto" | "oficial" | "mep"

export function rateValue(rates: InvestmentRates, key: RateKey): number {
  const value = rates[key]
  if (!Number.isFinite(value) || value <= 0) throw new Error("Cotización no disponible")
  return value
}


export function toUsd(ars: number, usd: number, rate: number): number {
  return usd + (rate > 0 ? ars / rate : 0)
}


export function toArs(ars: number, usd: number, rate: number): number {
  return ars + usd * rate
}


export function pnl(
  valueArs: number,
  valueUsd: number,
  costArs: number,
  costUsd: number,
  rate: number,
): { abs: number; pct: number } {
  const value = toUsd(valueArs, valueUsd, rate)
  const cost = toUsd(costArs, costUsd, rate)
  const abs = value - cost
  return { abs, pct: cost > 0 ? (abs / cost) * 100 : 0 }
}
