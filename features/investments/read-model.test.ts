import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { deriveInvestmentData, getAssetUnitPriceDirect, type QuoteAsset } from "./read-model"
import { snapshotInvestmentValuations } from "./snapshots"
import { deriveDashboardInvestment, type DashboardInvestmentInput } from "./dashboard-snapshot"

const mocks = vi.hoisted(() => ({ client: vi.fn(), admin: vi.fn(), profile: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mocks.admin }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: vi.fn(), getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires" }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: mocks.profile }))

let rows: { coin_id: string; symbol: string; price_usd: number; created_at?: string }[]
const asset: QuoteAsset = { type: "crypto", name: "USDT en spot", ticker: "USDT", coin_id: "tether", current_unit_price_ars: null, current_unit_price_usd: null }
function portfolioSnapshot(data: Record<string, unknown[]>, cashArs = 0) {
  return { data: {
    accounts: data.accounts ?? [], assets: data.assets ?? [], duals: data.dual_investments ?? [],
    crypto_coins: data.crypto_prices ?? [], crypto_symbols: data.crypto_prices ?? [], market_quotes: data.market_prices ?? [],
    exchange_rates: data.exchange_rates ?? [],
    totals: (data.accounts as { id: string }[] ?? []).map((account) => ({ account_id: account.id, cash_ars: cashArs, cash_usd: 0, cash_ars_partial: false, cash_usd_partial: false, future_event_review: false, realized_proceeds_ars: 0, realized_proceeds_usd: 0, realized_cost_ars: 0, realized_cost_usd: 0, unknown_realized_count: 0 })),
  }, error: null }
}
const valuationToken = { revision: "1", date: "2026-11-07" }
function snapshotRpc(read: () => ReturnType<typeof portfolioSnapshot>, write: (args: { p_token: unknown; p_rows: unknown } | undefined) => Promise<{ error: null }>) {
  return async (name: string, args?: { p_token: unknown; p_rows: unknown }) => {
    if (name === "investment_valuation_token") return { data: valuationToken, error: null }
    if (name === "investment_read_snapshot") return read()
    if (name === "write_investment_valuation_snapshots") return write(args)
    throw new Error(`Unexpected RPC: ${name}`)
  }
}
beforeEach(() => {
  rows = []
  mocks.profile.mockReset()
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({ tether: { usd: 1.01 } }))))
  mocks.client.mockImplementation(async () => ({ rpc: async (_name: string, args: { p_coin_id: string | null; p_ticker: string | null }) => ({ data: { crypto: rows.find((row) => args.p_coin_id ? row.coin_id === args.p_coin_id : row.symbol.trim().toUpperCase() === args.p_ticker?.trim().toUpperCase()) ?? null, market: null }, error: null }), from: (table: string) => {
    const filters: ((row: (typeof rows)[number]) => boolean)[] = []
    const result = () => ({ data: table === "crypto_prices" ? rows.filter((row) => filters.every((filter) => filter(row))) : [], error: null })
    const query = {
      select: () => query, order: () => query, limit: () => query,
      eq: (key: string, value: unknown) => { filters.push((row) => row[key as keyof typeof row] === value); return query },
      ilike: (key: string, value: string) => { filters.push((row) => String(row[key as keyof typeof row]).toLowerCase() === value.toLowerCase()); return query },
      maybeSingle: async () => ({ data: result().data[0] ?? null, error: null }),
      then: (resolve: (value: ReturnType<typeof result>) => unknown) => Promise.resolve(result()).then(resolve),
    }
    return query
  } }))
})
afterEach(() => vi.unstubAllGlobals())

describe("missing investment crypto quotes", () => {
  it("matches portfolio cash and valuation when consuming one dashboard snapshot", async () => {
    const asset = { id: "coin", account_id: "wallet", type: "crypto", status: "open", name: "Coin", ticker: "SYM", coin_id: "coin-id", quantity: 2, cost_basis_ars: 0, cost_basis_usd: 9, cost_basis_known: true }
    const dual = { account_id: "wallet", source_asset_id: "coin", status: "pending", direction: "sell_high", principal_quantity: 2, strike_price: 8, principal_cost_basis_ars: 0, principal_cost_basis_usd: 9, counter_coin_id: null, counter_ticker: null }
    const rates = [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }]
    const prices = [{ coin_id: "coin-id", symbol: "SYM", price_usd: 10 }]
    const data: Record<string, unknown[]> = {
      accounts: [{ id: "wallet", type: "investment" }], assets: [asset], dual_investments: [dual], crypto_prices: prices, exchange_rates: rates,
      investment_movements: [
        { account_id: "wallet", type: "opening", asset_id: null, amount_ars: 50, amount_usd: 0 },
        { account_id: "wallet", type: "expense", asset_id: "coin", amount_ars: -90, amount_usd: 0 },
      ],
      transactions: [{ account_id: "bank", destination_account_id: "wallet", amount_ars: 100, amount_usd_oficial: 0 }],
    }
    mocks.client.mockResolvedValue({ rpc: async () => portfolioSnapshot(data, 150), from: (table: string) => {
      const query = { select: () => query, order: () => query, eq: () => query, in: () => query, or: () => query,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: data[table] ?? [], error: null }).then(resolve) }
      return query
    } })
    const legacy = await deriveInvestmentData()
    if ("error" in legacy) throw new Error(legacy.error)
    const summary = legacy.summaries.get("wallet")!
    const snapshot = deriveDashboardInvestment({ future_event_review: false, cash_ars: 150, cash_usd: 0, assets: [asset], duals: [dual], crypto_coins: prices, crypto_symbols: [], market_quotes: [], exchange_rates: rates } as unknown as DashboardInvestmentInput)
    expect(snapshot.total).toEqual({ cash_ars: summary.cash_ars, cash_usd: summary.cash_usd, value_ars: summary.value_ars, value_usd: summary.value_usd, unpriced_asset_count: summary.unpriced_asset_count })
    expect(snapshot.rates.crypto).toBe(legacy.rates.crypto)
  })
  it("keeps missing valuation and unknown cost explicit in portfolio read data", async () => {
    const data: Record<string, unknown[]> = {
      accounts: [{ id: "wallet", type: "investment" }],
      assets: [{ id: "reward", account_id: "wallet", type: "crypto", name: "Reward", ticker: "RWD", coin_id: "reward-coin", quantity: 2, status: "open", cost_basis_usd: 0, cost_basis_ars: 0, cost_basis_known: false }],
      exchange_rates: [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }],
    }
    const snapshots = vi.fn().mockResolvedValue({ error: null })
    const client = { rpc: snapshotRpc(() => portfolioSnapshot(data), snapshots), from: (table: string) => {
      const query = { select: () => query, order: () => query, eq: () => query, in: () => query, or: () => query,
        upsert: snapshots,
        then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: data[table] ?? [], error: null }).then(resolve) }
      return query
    } }
    mocks.client.mockResolvedValue(client)
    const missing = await deriveInvestmentData()
    expect(missing).not.toHaveProperty("error")
    if ("error" in missing) throw new Error(missing.error)
    expect(missing.assetsByAccount.get("wallet")?.[0]).toMatchObject({ price_unavailable: true, current_value_usd: 0, cost_basis_known: false })
    expect(missing.summaries.get("wallet")).toMatchObject({ unpriced_asset_count: 1, unknown_cost_count: 1 })
    data.crypto_prices = [{ coin_id: "reward-coin", symbol: "RWD", price_usd: 8 }]
    const priced = await deriveInvestmentData()
    if ("error" in priced) throw new Error(priced.error)
    expect(priced.assetsByAccount.get("wallet")?.[0]).toMatchObject({ price_unavailable: false, current_value_usd: 16, cost_basis_known: false })
    expect(priced.summaries.get("wallet")).toMatchObject({ unpriced_asset_count: 0, unknown_cost_count: 1 })
    mocks.admin.mockReturnValue(client)
    mocks.profile.mockResolvedValue({ id: "administrator", role: "admin" })
    expect(await snapshotInvestmentValuations()).toEqual({ success: true })
    expect(snapshots).toHaveBeenLastCalledWith({ p_token: valuationToken, p_rows: [expect.objectContaining({ value_usd: 16, cost_basis_known: false, valuation_complete: true })] })
    data.crypto_prices = []
    expect(await snapshotInvestmentValuations()).toEqual({ success: true })
    expect(snapshots).toHaveBeenLastCalledWith({ p_token: valuationToken, p_rows: [expect.objectContaining({ value_usd: 0, cost_basis_known: false, valuation_complete: false })] })
    expect(fetch).not.toHaveBeenCalled()
  })
  it("marks a valuation snapshot incomplete when a dual lacks a spot quote", async () => {
    const data: Record<string, unknown[]> = {
      accounts: [{ id: "wallet", type: "investment" }],
      assets: [{ id: "coin", account_id: "wallet", type: "crypto", name: "Coin", ticker: "C", coin_id: "coin", quantity: 0, status: "closed", cost_basis_usd: 0, cost_basis_ars: 0 }],
      dual_investments: [{ id: "dual", account_id: "wallet", source_asset_id: "coin", status: "pending", direction: "sell_high", principal_quantity: 2, strike_price: 10, principal_cost_basis_ars: 0, principal_cost_basis_usd: 5 }],
      exchange_rates: [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }],
    }
    const upsert = vi.fn().mockResolvedValue({ error: null })
    mocks.profile.mockResolvedValue({ id: "administrator", role: "admin" })
    mocks.admin.mockReturnValue({ rpc: snapshotRpc(() => portfolioSnapshot(data), upsert) })
    expect(await snapshotInvestmentValuations()).toEqual({ success: true })
    expect(upsert).toHaveBeenCalledWith({ p_token: valuationToken, p_rows: [expect.objectContaining({ valuation_complete: false })] })
  })
  it("persists a partial-cash valuation as incomplete", async () => {
    const data: Record<string, unknown[]> = {
      accounts: [{ id: "wallet", type: "investment" }],
      exchange_rates: [{ rate_type: "usd_oficial", sell_rate: 1000 }, { rate_type: "usd_crypto", sell_rate: 1200 }],
    }
    const upsert = vi.fn().mockResolvedValue({ error: null })
    mocks.profile.mockResolvedValue({ id: "administrator", role: "admin" })
    mocks.admin.mockReturnValue({ rpc: snapshotRpc(() => {
      const result = portfolioSnapshot(data, 100)
      Object.assign(result.data.totals[0], { cash_ars_partial: true, cash_usd_partial: false })
      return result
    }, upsert) })
    expect(await snapshotInvestmentValuations()).toEqual({ success: true })
    expect(upsert).toHaveBeenCalledWith({ p_token: valuationToken, p_rows: [expect.objectContaining({ valuation_complete: false })] })
  })
  it("does not write valuation snapshots after a portfolio read failure", async () => {
    const snapshots = vi.fn()
    mocks.profile.mockResolvedValue({ id: "administrator", role: "admin" })
    const rpc = vi.fn(async (name: string) => name === "investment_valuation_token"
      ? { data: valuationToken, error: null }
      : { data: null, error: { message: "read failed" } })
    mocks.admin.mockReturnValue({ rpc, from: () => ({ upsert: snapshots }) })
    expect(await snapshotInvestmentValuations()).toEqual({ success: false, error: "read failed" })
    expect(rpc.mock.calls.map(([name]) => name)).toEqual(["investment_valuation_token", "investment_read_snapshot"])
    expect(snapshots).not.toHaveBeenCalled()
  })
  it("looks up a missing saved quote and uses its actual USD value", async () => {
    expect(await getAssetUnitPriceDirect(asset)).toMatchObject({ currency: "USD", price: 1.01 })
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("ids=tether"), expect.objectContaining({ signal: expect.any(AbortSignal) }))
  })
  it("prefers a saved identity match without a provider call", async () => {
    rows = [{ coin_id: "tether", symbol: "USDT", price_usd: 0.98 }]
    expect(await getAssetUnitPriceDirect(asset)).toMatchObject({ currency: "USD", price: 0.98 })
    expect(fetch).not.toHaveBeenCalled()
  })
  it("does not borrow another coin's quote when symbols collide", async () => {
    rows = [{ coin_id: "other-coin", symbol: "USDT", price_usd: 999 }]
    expect(await getAssetUnitPriceDirect(asset)).toMatchObject({ currency: "USD", price: 1.01 })
  })
  it("resolves canonical symbols for older positions without coin IDs", async () => {
    expect(await getAssetUnitPriceDirect({ ...asset, coin_id: null, ticker: " usdt " })).toMatchObject({ currency: "USD", price: 1.01 })
  })
  it("leaves an unavailable provider quote missing instead of assuming a dollar peg", async () => {
    vi.mocked(fetch).mockRejectedValue(new Error("Provider unavailable"))
    expect(await getAssetUnitPriceDirect(asset)).toBeNull()
  })
  it.each([0, -1, "1.00", null])("rejects an invalid provider price: %j", async (usd) => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ tether: { usd } })))
    expect(await getAssetUnitPriceDirect(asset)).toBeNull()
  })
})


describe("investment quote provenance", () => {
  it("keeps the saved quote timestamp rather than presenting lookup time as freshness", async () => {
    rows = [{ coin_id: "tether", symbol: "USDT", price_usd: 1.01, created_at: "2026-11-03T12:00:00Z" }]
    expect(await getAssetUnitPriceDirect(asset)).toMatchObject({ price: 1.01, source: "saved_crypto", recordedAt: "2026-11-03T12:00:00Z" })
    expect(fetch).not.toHaveBeenCalled()
  })
  it("uses the provider timestamp when supplied by the cached price endpoint", async () => {
    vi.mocked(fetch).mockResolvedValue(new Response(JSON.stringify({ tether: { usd: 1.01, last_updated_at: 1793707200 } })))
    expect(await getAssetUnitPriceDirect(asset)).toMatchObject({ source: "coingecko", recordedAt: new Date(1793707200000).toISOString() })
    expect(fetch).toHaveBeenCalledWith(expect.stringContaining("include_last_updated_at=true"), expect.anything())
  })
  it("leaves unknown freshness unknown and marks a manually supplied price", async () => {
    expect(await getAssetUnitPriceDirect(asset)).toMatchObject({ source: "coingecko", recordedAt: null })
    expect(await getAssetUnitPriceDirect({ ...asset, type: "stock", coin_id: null, ticker: "AAPL", current_unit_price_usd: 200 })).toMatchObject({ price: 200, source: "manual", recordedAt: null })
  })
})
