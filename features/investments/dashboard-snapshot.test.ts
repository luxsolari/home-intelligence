import { describe, expect, it } from "vitest"
import { deriveDashboardInvestment, type DashboardInvestmentInput } from "./dashboard-snapshot"
import type { Asset, CryptoPrice, DualInvestment, ExchangeRate, MarketPrice } from "@/lib/types"

function input(): DashboardInvestmentInput {
  return {
    future_event_review: false, cash_ars: 300, cash_usd: 7, cash_ars_partial: false, cash_usd_partial: false,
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
  it("rejects contaminated or unverified investments at the derivation boundary", () => {
    for (const flag of [true, undefined]) {
      expect(() => deriveDashboardInvestment({ ...input(), future_event_review: flag } as DashboardInvestmentInput)).toThrow(/revisi/i)
    }
  })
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

  it("marks a fully locked unquoted source as partial without adding its acquisition cost", () => {
    const data = input()
    data.assets = [{ ...data.assets[0], quantity: 0 }]
    data.crypto_coins = []
    data.crypto_symbols = []
    expect(deriveDashboardInvestment(data).total).toEqual({
      cash_ars: 300, cash_usd: 7, value_ars: 0, value_usd: 0, unpriced_asset_count: 1,
    })
  })

  it("excludes a buy_low contract missing its counter quote while retaining priced holdings", () => {
    const data = input()
    data.assets = [data.assets[0]]
    data.duals = [{ ...data.duals[0], direction: "buy_low", counter_coin_id: "missing-counter", counter_ticker: "BTC" }]
    const result = deriveDashboardInvestment(data)
    expect(result.total).toEqual({ cash_ars: 300, cash_usd: 7, value_ars: 0, value_usd: 20, unpriced_asset_count: 1 })
  })

  it("counts unpriced liquid and locked positions separately", () => {
    const data = input()
    data.assets = [data.assets[0]]
    data.crypto_coins = []
    data.crypto_symbols = []
    data.duals.push({ ...data.duals[0], principal_quantity: 1 })
    expect(deriveDashboardInvestment(data).total).toEqual({
      cash_ars: 300, cash_usd: 7, value_ars: 0, value_usd: 0, unpriced_asset_count: 3,
    })
  })

  it("includes the buy_low value when both quotes are available", () => {
    const data = input()
    data.assets = [{ ...data.assets[0], quantity: 0 }]
    data.duals = [{ ...data.duals[0], direction: "buy_low", counter_coin_id: "counter", counter_ticker: "BTC" }]
    data.crypto_coins.push({ coin_id: "counter", symbol: "BTC", price_usd: 4 } as CryptoPrice)
    expect(deriveDashboardInvestment(data).total).toEqual({
      cash_ars: 300, cash_usd: 7, value_ars: 0, value_usd: 10, unpriced_asset_count: 0,
    })
  })

  it("treats absent cash completeness as partial when called directly", () => {
    const data = input()
    delete (data as Partial<DashboardInvestmentInput>).cash_usd_partial
    expect(deriveDashboardInvestment(data).cashPartial).toEqual({ ars: false, usd: true })
  })

  it("fails when required rates are missing", () => {
    const data = input()
    data.exchange_rates = []
    expect(() => deriveDashboardInvestment(data)).toThrow("No hay cotizaciones válidas")
  })
})
