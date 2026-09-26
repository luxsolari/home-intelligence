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


export type RateKey = "crypto" | "oficial" | "mep"

export function rateValue(rates: InvestmentRates, key: RateKey): number {
  const value = rates[key]
  if (!Number.isFinite(value) || value <= 0) throw new Error("Cotización no disponible")
  return value
}

/** Convierte un par (ARS, USD) a un total en USD usando ARS por USD. */
export function toUsd(ars: number, usd: number, rate: number): number {
  return usd + (rate > 0 ? ars / rate : 0)
}

/** Convierte un par (ARS, USD) a un total en ARS. */
export function toArs(ars: number, usd: number, rate: number): number {
  return ars + usd * rate
}

/** Ganancia/pérdida en USD y porcentaje entre valor y costo base. */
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
