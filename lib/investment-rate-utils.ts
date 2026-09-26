import type { ExchangeRate, InvestmentRates } from "@/lib/types"

type RateRow = Pick<ExchangeRate, "rate_type" | "buy_rate" | "sell_rate">

/** Input rows are newest first. A missing required rate is not a $1 exchange rate. */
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
