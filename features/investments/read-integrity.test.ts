import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { deriveInvestmentData, getAccountCash, getAssetUnitPriceDirect } from "./read-model"

const mocks = vi.hoisted(() => ({ client: vi.fn(), scope: vi.fn(), profile: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: mocks.scope }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: mocks.profile }))

beforeEach(() => { vi.clearAllMocks(); mocks.scope.mockResolvedValue("all") })
afterEach(() => vi.unstubAllGlobals())

describe("investment financial reads", () => {
  it("uses one complete cash snapshot for an account", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { totals: [{ account_id: "wallet", cash_ars: 1501, cash_usd: 2, cash_ars_partial: false, cash_usd_partial: false, future_event_review: false }] }, error: null })
    mocks.client.mockResolvedValue({ rpc })
    expect(await getAccountCash("wallet")).toEqual({ ars: 1501, usd: 2 })
    expect(rpc).toHaveBeenCalledWith("investment_read_snapshot", { p_mine: false, p_account_id: "wallet", p_cash_only: true })
  })

  it("rejects cash prechecks when legacy future events require review", async () => {
    for (const flag of [true, undefined]) {
      mocks.client.mockResolvedValue({ rpc: vi.fn().mockResolvedValue({ data: { totals: [{ account_id: "wallet", cash_ars: 100, cash_usd: 0, cash_ars_partial: false, cash_usd_partial: false, future_event_review: flag }] }, error: null }) })
      await expect(getAccountCash("wallet")).rejects.toThrow(/revis/i)
    }
  })

  it("rejects uncertain and missing cash completeness in write prechecks", async () => {
    for (const flags of [{ cash_ars_partial: true, cash_usd_partial: false }, {}]) {
      mocks.client.mockResolvedValue({ rpc: vi.fn().mockResolvedValue({ data: { totals: [{ account_id: "wallet", cash_ars: 100, cash_usd: 0, ...flags }] }, error: null }) })
      await expect(getAccountCash("wallet")).rejects.toThrow()
    }
  })

  it("makes the portfolio unavailable instead of presenting a future-mutated position", async () => {
    for (const flag of [true, undefined]) {
      mocks.client.mockResolvedValue({ rpc: vi.fn().mockResolvedValue({ error: null, data: {
        accounts: [{ id: "wallet", type: "investment" }],
        totals: [{ account_id: "wallet", cash_ars: 100, cash_usd: 0, cash_ars_partial: false, cash_usd_partial: false, future_event_review: flag, realized_proceeds_ars: 0, realized_proceeds_usd: 0, realized_cost_ars: 0, realized_cost_usd: 0, unknown_realized_count: 0 }],
        assets: [], duals: [], crypto_coins: [], crypto_symbols: [], market_quotes: [],
        exchange_rates: [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }],
      } }) })
      expect(await deriveInvestmentData()).toEqual({ error: expect.stringMatching(/revisi/i) })
    }
  })

  it("propagates partial cash into the portfolio summary", async () => {
    mocks.client.mockResolvedValue({ rpc: vi.fn().mockResolvedValue({ error: null, data: {
      accounts: [{ id: "wallet", type: "investment" }],
      totals: [{ account_id: "wallet", cash_ars: 20, cash_usd: 0, cash_ars_partial: true, cash_usd_partial: false, future_event_review: false, realized_proceeds_ars: 0, realized_proceeds_usd: 0, realized_cost_ars: 0, realized_cost_usd: 0, unknown_realized_count: 0 }],
      assets: [], duals: [], crypto_coins: [], crypto_symbols: [], market_quotes: [],
      exchange_rates: [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }],
    } }) })
    const result = await deriveInvestmentData()
    if ("error" in result) throw new Error(result.error)
    expect(result.summaries.get("wallet")).toMatchObject({ cash_ars: 20, cash_ars_partial: true, cash_usd_partial: false })
  })

  it("rejects malformed cash totals rather than allowing an unsafe precheck", async () => {
    mocks.client.mockResolvedValue({ rpc: vi.fn().mockResolvedValue({ data: { totals: [{ account_id: "wallet", cash_ars: "not-a-number", cash_usd: 0 }] }, error: null }) })
    await expect(getAccountCash("wallet")).rejects.toThrow("No se pudo consultar el efectivo")
  })

  it("fails closed when the cash snapshot fails", async () => {
    mocks.client.mockResolvedValue({ rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "database unavailable" } }) })
    await expect(getAccountCash("wallet")).rejects.toThrow("database unavailable")
  })

  it("derives a scoped portfolio from one coherent snapshot with all per-account totals", async () => {
    mocks.scope.mockResolvedValue("mine")
    mocks.profile.mockResolvedValue({ id: "actor" })
    const rpc = vi.fn().mockResolvedValue({ data: {
      accounts: [{ id: "wallet", type: "investment" }],
      totals: [{ account_id: "wallet", cash_ars: 1501, cash_usd: 3, cash_ars_partial: false, cash_usd_partial: false, future_event_review: false, realized_proceeds_ars: 7, realized_proceeds_usd: 8, realized_cost_ars: 4, realized_cost_usd: 5, unknown_realized_count: 2 }],
      assets: [{ id: "coin", account_id: "wallet", type: "crypto", status: "open", name: "Coin", ticker: "SYM", coin_id: "coin", quantity: 2, cost_basis_ars: 0, cost_basis_usd: 9 }],
      duals: [], crypto_coins: [{ coin_id: "coin", symbol: "SYM", price_usd: 10 }], crypto_symbols: [], market_quotes: [],
      exchange_rates: [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }],
    }, error: null })
    mocks.client.mockResolvedValue({ rpc })
    const result = await deriveInvestmentData()
    if ("error" in result) throw new Error(result.error)
    expect(result.summaries.get("wallet")).toMatchObject({ cash_ars: 1501, cash_usd: 3, value_usd: 20, realized_proceeds_ars: 7, realized_cost_usd: 5, unknown_realized_count: 2 })
    expect(rpc).toHaveBeenCalledWith("investment_read_snapshot", { p_mine: true, p_account_id: null, p_cash_only: false })
    expect(rpc).toHaveBeenCalledTimes(1)
  })

  it("rejects incomplete per-account aggregate data", async () => {
    mocks.client.mockResolvedValue({ rpc: vi.fn().mockResolvedValue({ error: null, data: {
      accounts: [{ id: "wallet", type: "investment" }], totals: [{ account_id: "wallet", cash_ars: 5 }],
      assets: [], duals: [], crypto_coins: [], crypto_symbols: [], market_quotes: [],
      exchange_rates: [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }],
    } }) })
    expect(await deriveInvestmentData()).toHaveProperty("error")
  })

  it("marks an unpriced pending dual as incomplete", async () => {
    mocks.client.mockResolvedValue({ rpc: vi.fn().mockResolvedValue({ error: null, data: {
      accounts: [{ id: "wallet", type: "investment" }],
      totals: [{ account_id: "wallet", cash_ars: 0, cash_usd: 0, cash_ars_partial: false, cash_usd_partial: false, future_event_review: false, realized_proceeds_ars: 0, realized_proceeds_usd: 0, realized_cost_ars: 0, realized_cost_usd: 0, unknown_realized_count: 0 }],
      assets: [{ id: "coin", account_id: "wallet", type: "crypto", status: "closed", name: "Coin", coin_id: "coin", ticker: "C", quantity: 0, cost_basis_ars: 0, cost_basis_usd: 0 }],
      duals: [{ id: "dual", account_id: "wallet", source_asset_id: "coin", status: "pending", direction: "sell_high", principal_quantity: 2, strike_price: 10, principal_cost_basis_ars: 0, principal_cost_basis_usd: 5 }],
      crypto_coins: [], crypto_symbols: [], market_quotes: [],
      exchange_rates: [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }],
    } }) })
    const result = await deriveInvestmentData()
    if ("error" in result) throw new Error(result.error)
    expect(result.summaries.get("wallet")).toMatchObject({ value_usd: 0, unpriced_asset_count: 1 })
    expect(result.dualByAccount.get("wallet")?.[0]).toMatchObject({ current_value_usd: 0, price_unavailable: true })
  })

  it("finds a whitespace-normalized saved quote beyond the history cap", async () => {
    const query = { select: () => query, ilike: () => query, order: () => query, limit: () => query,
      maybeSingle: async () => ({ data: null, error: null }) }
    const rpc = vi.fn().mockResolvedValue({ data: { crypto: { coin_id: "other", symbol: " SYM ", price_usd: 7 }, market: null }, error: null })
    mocks.client.mockResolvedValue({ from: () => query, rpc })
    expect(await getAssetUnitPriceDirect({ type: "crypto", name: "Coin", ticker: "SYM", coin_id: null, current_unit_price_ars: null, current_unit_price_usd: null })).toMatchObject({ price: 7, source: "saved_crypto" })
    expect(rpc).toHaveBeenCalledWith("investment_quote_snapshot", { p_type: "crypto", p_name: "Coin", p_ticker: "SYM", p_coin_id: null })
  })

  it("fails closed when the saved quote query fails", async () => {
    mocks.client.mockResolvedValue({ rpc: vi.fn().mockResolvedValue({ data: null, error: { message: "quote database unavailable" } }) })
    vi.stubGlobal("fetch", vi.fn())
    await expect(getAssetUnitPriceDirect({ type: "crypto", name: "Coin", ticker: "C", coin_id: "coin", current_unit_price_ars: null, current_unit_price_usd: null })).rejects.toThrow("quote database unavailable")
  })

  it("does not broaden mine scope when the actor is unavailable", async () => {
    mocks.scope.mockResolvedValue("mine")
    mocks.profile.mockResolvedValue(null)
    mocks.client.mockResolvedValue({ rpc: vi.fn() })
    await expect(deriveInvestmentData()).rejects.toThrow("No se pudo identificar tu sesión")
  })
})
