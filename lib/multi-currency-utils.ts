export type CurrencyField = "ars" | "usdOficial" | "usdCrypto"

export interface CurrencyAmounts {
  ars: number
  usdOficial: number
  usdCrypto: number
}

export type CurrencyAmountDrafts = Record<CurrencyField, string>

export interface CurrencyPins {
  ars: boolean
  usdOficial: boolean
  usdCrypto: boolean
}

export interface CurrencyMarketRates {
  oficialBuy: number
  oficialSell: number
  cryptoBuy: number
  cryptoSell: number
}

const round = (value: number) => Number(value.toFixed(6))

export function currencyAmountsToDrafts(values: CurrencyAmounts): CurrencyAmountDrafts {
  return {
    ars: values.ars === 0 ? "" : String(values.ars),
    usdOficial: values.usdOficial === 0 ? "" : String(values.usdOficial),
    usdCrypto: values.usdCrypto === 0 ? "" : String(values.usdCrypto),
  }
}

export function recalculateCurrencyAmounts(
  source: CurrencyField,
  values: CurrencyAmounts,
  pins: CurrencyPins,
  rates: CurrencyMarketRates,
): CurrencyAmounts {
  const next = { ...values }
  let arsBase = values.ars

  if (source === "ars") {
    arsBase = values.ars
  } else if (source === "usdOficial") {
    arsBase = values.usdOficial * rates.oficialBuy
    if (!pins.ars) next.ars = round(arsBase)
  } else {
    arsBase = values.usdCrypto * rates.cryptoBuy
    if (!pins.ars) next.ars = round(arsBase)
  }

  if (source !== "usdOficial" && !pins.usdOficial) {
    next.usdOficial = rates.oficialSell > 0 ? round(arsBase / rates.oficialSell) : 0
  }
  if (source !== "usdCrypto" && !pins.usdCrypto) {
    next.usdCrypto = rates.cryptoSell > 0 ? round(arsBase / rates.cryptoSell) : 0
  }

  return next
}

export function updateCurrencyAmountFromDraft(
  source: CurrencyField,
  draft: string,
  values: CurrencyAmounts,
  pins: CurrencyPins,
  rates: CurrencyMarketRates,
): { values: CurrencyAmounts; drafts: CurrencyAmountDrafts } {
  const sourceValues = { ...values, [source]: Number.parseFloat(draft) || 0 }
  const nextValues = recalculateCurrencyAmounts(source, sourceValues, pins, rates)

  return {
    values: nextValues,
    drafts: {
      ...currencyAmountsToDrafts(nextValues),
      [source]: draft,
    },
  }
}

export function calculateEffectiveRates(values: CurrencyAmounts): {
  oficial: number | null
  crypto: number | null
} {
  return {
    oficial: values.usdOficial > 0 ? round(values.ars / values.usdOficial) : null,
    crypto: values.usdCrypto > 0 ? round(values.ars / values.usdCrypto) : null,
  }
}
