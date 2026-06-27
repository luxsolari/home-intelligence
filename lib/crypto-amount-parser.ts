/**
 * Utilidad para parsear cadenas de texto en formato "cantidad ticker"
 * usadas en el formulario de activos crypto.
 *
 * Ejemplos válidos: "100 BTC", "0.5 ETH", "1.25 USDT"
 * Ejemplos inválidos: "BTC 100", "50000", "", "   "
 */

export interface ParsedCryptoAmount {
  quantity: number | null
  ticker: string | null
  parsed: boolean
}

const AMOUNT_TICKER_REGEX = /^([\d.]+)\s+([A-Za-z]+)$/

/**
 * Parsea una cadena "cantidad ticker" (ej: "100 BTC") en sus partes
 * estructuradas. Retorna parsed=false si el formato no es válido o
 * la cantidad no es un número positivo finito.
 */
export function parseAmountAndTicker(input: string): ParsedCryptoAmount {
  const FAILURE: ParsedCryptoAmount = { quantity: null, ticker: null, parsed: false }

  const trimmed = input.trim()
  if (!trimmed) return FAILURE

  const match = AMOUNT_TICKER_REGEX.exec(trimmed)
  if (!match) return FAILURE

  const quantity = parseFloat(match[1])
  if (!isFinite(quantity) || quantity <= 0) return FAILURE

  const ticker = match[2].toUpperCase()

  return { quantity, ticker, parsed: true }
}
