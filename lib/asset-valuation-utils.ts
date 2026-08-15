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

/**
 * Un precio solo cuenta si es estrictamente positivo.
 *
 * Cambio deliberado respecto del código anterior a 0.25.0, que solo chequeaba
 * `!= null`: una fila de precio con 0 (sync fallido que escribe 0, o un dato
 * corrupto) valuaba la posición en 0 y la hacía desaparecer del total de la
 * cartera. Tratar 0 como "sin precio" hace que caiga al costo — el mismo
 * fallback que cuando no hay ninguna cotización — y que las operaciones que
 * derivan montos pidan el valor a mano en vez de registrar un movimiento de
 * valor cero. Los negativos se descartan por la misma razón.
 */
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
 *
 * El monto derivado queda en la moneda en que cotiza el activo (cripto → USD,
 * bursátiles → ARS), que puede no coincidir con la moneda del costo base de la
 * posición. En un gasto sobre un activo eso hace que realized_proceeds_* y
 * realized_cost_* caigan en baldes distintos y la P&L realizada se resuelva
 * recién al normalizar por FX en lectura, según el toggle de cotización.
 * Es intencional: el valor de mercado está denominado en la moneda en que el
 * activo cotiza, y normalizar en lectura es preferible a congelar un tipo de
 * cambio en el momento de la escritura. Quien necesite que los baldes coincidan
 * puede usar el override manual y elegir la moneda del costo.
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
