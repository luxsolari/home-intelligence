import { describe, expect, it } from "vitest"
import { deriveDashboardInvestment, type DashboardInvestmentInput } from "./dashboard-snapshot"
import type { Asset, CryptoPrice, DualInvestment, ExchangeRate, MarketPrice } from "@/lib/types"

function input(): DashboardInvestmentInput {
  return {
    cash_ars: 300, cash_usd: 7,
    assets: [
      { id: "coin", type: "crypto", status: "open", name: "Coin", coin_id: "coin-id", ticker: "SAME", quantity: 2 } as Asset,
      { id: "missing", type: "crypto", status: "open", name: "Missing", coin_id: "missing-id", ticker: "SAME", quantity: 3 } as Asset,
      { id: "fund", type: "fci", status: "open", name: "My Fund", quantity: 4 } as Asset,
      { id: "house", type: "real_estate", status: "open", name: "House", stated_value_ars: 50 } as Asset,
    ],
    duals: [{ source_asset_id: "coin", direction: "sell_high", principal_quantity: 2, strike_price: 8, principal_cost_basis_ars: 0, principal_cost_basis_usd: 9 } as DualInvestment],
    crypto_coins: [{ coin_id: "coin-id", symbol: "SAME", price_usd: 10 } as CryptoPrice],
    crypto_symbols: [{ coin_id: "unrelated", symbol: "SAME", price_usd: 999 } as CryptoPrice],
    market_quotes: [{ asset_class: "fci", symbol: " my fund ", price_ars: 100 } as MarketPrice],
    exchange_rates: [
      { rate_type: "usd_oficial", sell_rate: 1000 } as ExchangeRate,
      { rate_type: "usd_crypto", sell_rate: 1200 } as ExchangeRate,
    ],
  }
}

describe("dashboard investment snapshot", () => {
  it("uses saved identities, native currencies, locked value and explicit missing prices", () => {
    const result = deriveDashboardInvestment(input())
    expect(result.total).toEqual({ cash_ars: 300, cash_usd: 7, value_ars: 450, value_usd: 36, unpriced_asset_count: 1 })
    expect(result.rates.crypto).toBe(1200)
  })

  it("keeps a closed source for its pending contract but does not value it twice", () => {
    const data = input()
    data.assets[0].status = "closed"
    expect(deriveDashboardInvestment(data).total.value_usd).toBe(16)
  })

  it("fails when required rates are missing", () => {
    const data = input()
    data.exchange_rates = []
    expect(() => deriveDashboardInvestment(data)).toThrow("No hay cotizaciones válidas")
  })
})
