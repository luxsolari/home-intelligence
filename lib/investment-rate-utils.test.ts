import { describe, expect, it } from "vitest"
import { resolveInvestmentRates } from "./investment-rate-utils"
import { rateValue } from "@/components/activos/constants"
import type { ExchangeRate } from "./types"

const rate = (type: ExchangeRate["rate_type"], sell: number) => ({
  rate_type: type,
  buy_rate: sell - 10,
  sell_rate: sell,
})

describe("investment rate resolution", () => {
  it("uses the latest valid rates and only falls back to oficial for optional MEP", () => {
    expect(resolveInvestmentRates([
      rate("usd_crypto", 1612.51),
      rate("usd_crypto", 1600),
      rate("usd_oficial", 1545),
    ])).toEqual({ oficial: 1545, crypto: 1612.51, mep: 1545 })
  })

  it("does not invent a $1 rate when the required rows are missing", () => {
    expect(resolveInvestmentRates([])).toBeNull()
    expect(resolveInvestmentRates([rate("usd_oficial", 1545)])).toBeNull()
  })

  it("rejects an invalid latest crypto rate instead of using an older one", () => {
    expect(resolveInvestmentRates([
      rate("usd_crypto", 0),
      rate("usd_crypto", 1612.51),
      rate("usd_oficial", 1545),
    ])).toBeNull()
  })

  it("does not show a synthetic rate in Activos if invalid rates reach the client", () => {
    expect(() => rateValue({ oficial: 0, crypto: 0, mep: 0 }, "crypto"))
      .toThrow("Cotización no disponible")
  })
})
