interface CalculateNetWorthInput {
  liquid: {
    ars: number
    usd_oficial: number
    usd_crypto: number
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

export function calculateNetWorthUsd(input: CalculateNetWorthInput): NetWorthBreakdown {
  const rate = safeNumber(input.rate)
  const liquidArs = safeNumber(input.liquid.ars)
  const liquidUsdOficial = safeNumber(input.liquid.usd_oficial)
  const liquidUsdCrypto = safeNumber(input.liquid.usd_crypto)
  const investmentArs = safeNumber(input.investments.ars)
  const investmentUsd = safeNumber(input.investments.usd)

  const liquidArsUsd = arsToUsd(liquidArs, rate)
  const liquidDirectUsd = liquidUsdOficial + liquidUsdCrypto
  const liquidUsd = liquidArsUsd + liquidDirectUsd
  const investmentArsUsd = arsToUsd(investmentArs, rate)
  const investmentDirectUsd = investmentUsd
  const investmentsUsd = investmentArsUsd + investmentDirectUsd

  return {
    liquidArs,
    liquidUsdOficial,
    liquidUsdCrypto,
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
