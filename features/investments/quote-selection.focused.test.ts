import { beforeEach, expect, it, vi } from "vitest"
import { getAssetUnitPriceDirect } from "./read-model"

const mocks = vi.hoisted(() => ({ client: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: vi.fn() }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: vi.fn() }))

beforeEach(() => vi.clearAllMocks())

it.each([
  { asset: { type: "crypto", name: "Coin", ticker: "SYM", coin_id: null, current_unit_price_ars: null, current_unit_price_usd: null }, old: { price_usd: 10, created_at: "2026-01-01" }, quote: { crypto: { coin_id: "coin", symbol: " SYM ", price_usd: 20, created_at: "2026-02-01" }, market: null }, currency: "USD" },
  { asset: { type: "stock", name: "Share", ticker: "SYM", coin_id: null, current_unit_price_ars: null, current_unit_price_usd: null }, old: { price_ars: 10, created_at: "2026-01-01" }, quote: { crypto: null, market: { asset_class: "stock", symbol: " SYM ", price_ars: 20, created_at: "2026-02-01" } }, currency: "ARS" },
] as const)("uses the normalized latest $asset.type quote even when an older exact match exists", async ({ asset, old, quote, currency }) => {
  const query = { select: () => query, eq: () => query, ilike: () => query, order: () => query, limit: () => query, maybeSingle: async () => ({ data: old, error: null }) }
  const rpc = vi.fn().mockResolvedValue({ data: quote, error: null })
  mocks.client.mockResolvedValue({ from: () => query, rpc })
  expect(await getAssetUnitPriceDirect(asset)).toMatchObject({ currency, price: 20, recordedAt: "2026-02-01" })
  expect(rpc).toHaveBeenCalledWith("investment_quote_snapshot", { p_type: asset.type, p_name: asset.name, p_ticker: asset.ticker, p_coin_id: asset.coin_id })
})
