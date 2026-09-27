// Net worth from account and investment balances
type NetWorthAccount = {
  type: string
  currency: "ARS" | "USD"
  balance: number
}

interface CalculateNetWorthInput {
  liquid: {
    ars: number
    usd: number
  }
  investments: {
    ars: number
    usd: number
  }
  rate: number
}

export interface NetWorthBreakdown {
  liquidArs: number
  liquidUsdOficial: number
  liquidUsdCrypto: number
  liquidArsUsd: number
  liquidDirectUsd: number
  liquidUsd: number
  investmentArs: number
  investmentUsd: number
  investmentArsUsd: number
  investmentDirectUsd: number
  investmentsUsd: number
  totalUsd: number
  rate: number
}

function safeNumber(value: number): number {
  return Number.isFinite(value) ? value : 0
}

function arsToUsd(ars: number, rate: number): number {
  const normalizedRate = safeNumber(rate)
  if (normalizedRate <= 0) return 0
  return safeNumber(ars) / normalizedRate
}

export function calculateLiquidNetWorthFromAccounts(accounts: NetWorthAccount[]) {
  return accounts.reduce(
    (total, account) => {
      if (account.type === "investment" || account.type === "legacy") return total

      if (account.currency === "USD") {
        total.usd += safeNumber(account.balance)
      } else {
        total.ars += safeNumber(account.balance)
      }
      return total
    },
    { ars: 0, usd: 0 },
  )
}

export function calculateNetWorthUsd(input: CalculateNetWorthInput): NetWorthBreakdown {
  if (!Number.isFinite(input.rate) || input.rate <= 0) {
    throw new Error("Cotización ARS/USD no disponible")
  }
  const rate = input.rate
  const liquidArs = safeNumber(input.liquid.ars)
  const liquidDirectUsd = safeNumber(input.liquid.usd)
  const investmentArs = safeNumber(input.investments.ars)
  const investmentUsd = safeNumber(input.investments.usd)

  const liquidArsUsd = arsToUsd(liquidArs, rate)
  const liquidUsd = liquidArsUsd + liquidDirectUsd
  const investmentArsUsd = arsToUsd(investmentArs, rate)
  const investmentDirectUsd = investmentUsd
  const investmentsUsd = investmentArsUsd + investmentDirectUsd

  return {
    liquidArs,
    liquidUsdOficial: liquidDirectUsd,
    liquidUsdCrypto: 0,
    liquidArsUsd,
    liquidDirectUsd,
    liquidUsd,
    investmentArs,
    investmentUsd,
    investmentArsUsd,
    investmentDirectUsd,
    investmentsUsd,
    totalUsd: liquidUsd + investmentsUsd,
    rate,
  }
}

// Multi-currency form calculations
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
