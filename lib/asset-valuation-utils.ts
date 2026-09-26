import type { AssetType, DualInvestmentDirection, LiveUnitPrice } from "@/lib/types"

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
 * lib/actions/investment-assets.ts, de modo que se cumpla la invariante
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

/** Precios en vivo necesarios para valuar el principal bloqueado de un contrato dual. */
export interface DualInvestmentPrices {
  /** Precio spot del activo bloqueado (source_asset), en USD. */
  sourceUnitPriceUsd?: number | null
  /**
   * Precio spot de la contraparte (counter_coin_id/counter_ticker), en USD.
   * Solo interviene en buy_low; en sell_high la contraparte es fiat.
   */
  counterUnitPriceUsd?: number | null
}

/** Contrato dual pendiente, reducido a lo que hace falta para valuarlo. */
export interface DualInvestmentValuationInput {
  direction: DualInvestmentDirection
  principalQuantity: number
  strikePrice: number
  principalCostBasisArs: number
  principalCostBasisUsd: number
}

/**
 * Valor conservador del principal bloqueado en un contrato dual pendiente:
 * nunca por encima de lo que la conversión al strike llegaría a pagar.
 *
 * Las dos direcciones NO son simétricas, y confundirlas fue el bug de la 0.26.2:
 *
 * - **sell_high** bloquea el activo base (ej. BTC) y el strike cotiza *ese mismo
 *   activo*. El clamp se aplica directo sobre su precio: pasado el strike te
 *   ejecutan y vendés ahí, así que el techo es el strike.
 *
 * - **buy_low** bloquea la moneda cotizante (ej. USDT) y el strike cotiza la
 *   *contraparte* (el BTC que comprarías), no el activo bloqueado. Clampear el
 *   precio del USDT contra un strike de 78.500 daba `max(1, 78.500) = 78.500`
 *   por unidad de USDT: 10.689 USDT valuados en US$839.086.500. El principal
 *   vale su propio spot, ajustado por el ratio de ejecución: si la contraparte
 *   cae por debajo del strike te asignan a ese precio, y lo que recibís vale
 *   `counterSpot / strike` de lo que bloqueaste. Por encima del strike no se
 *   ejecuta y conservás el principal intacto, de ahí el `min(1, …)`.
 *
 * Sin precio de la contraparte —`counter_coin_id` es opcional en el formulario—
 * el ratio no se puede calcular y el principal queda valuado a su propio spot,
 * que es exactamente el caso no ejecutado. Sin precio del activo bloqueado se
 * cae al costo, misma convención que computeAssetCurrentValue.
 *
 * Un strike no positivo es dato inválido: se ignora el clamp en vez de valuar
 * la posición en cero.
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
