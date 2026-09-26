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
