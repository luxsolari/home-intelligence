import type { AssetType, LiveUnitPrice } from "@/lib/types"

/** Tipos que se miden por cantidad × precio unitario (vs. valor declarado). */
export const QUANTITY_ASSET_TYPES: AssetType[] = ["crypto", "stock", "cedear", "fci", "bond"]

/** Precios candidatos para un activo, ya resueltos por el llamador. */
export interface UnitPriceCandidates {
  /** Precio cripto sincronizado (crypto_prices), en USD. */
  cryptoPriceUsd?: number | null
  /** Precio de mercado sincronizado (market_prices), en ARS. */
  marketPriceArs?: number | null
  /** Precio cargado a mano en el activo vía Revaluar. */
  manualUnitPriceUsd?: number | null
  manualUnitPriceArs?: number | null
}

/** Monto fiat de un movimiento sobre una posición. */
export interface MovementAmount {
  currency: "ARS" | "USD"
  amount: number
}

function positive(value: number | null | undefined): number | null {
  return value != null && value > 0 ? value : null
}

/**
 * Precio unitario vigente de un activo, o null si no hay ninguno disponible.
 *
 * Espeja exactamente la precedencia de computeAssetCurrentValue en
 * lib/actions/investments.ts, de modo que se cumpla la invariante
 * `precio × cantidad === valor actual` siempre que el resultado no sea null:
 * - cripto → solo el precio sincronizado; nunca el precio manual.
 * - inmuebles / activos físicos → sin precio unitario (usan valor declarado).
 * - bursátiles → precio de mercado (ARS) → manual USD → manual ARS.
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

/**
 * Monto fiat de un movimiento: el override manual si existe, si no la
 * derivación cantidad × precio en vivo. Null cuando no hay ninguno de los dos
 * — el llamador debe rechazar la operación y pedir el monto a mano.
 */
export function resolveMovementAmount(
  quantity: number,
  livePrice: LiveUnitPrice | null,
  override?: MovementAmount | null,
): MovementAmount | null {
  if (override) return override
  if (!livePrice) return null
  return { currency: livePrice.currency, amount: quantity * livePrice.price }
}
