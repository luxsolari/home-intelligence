import "server-only"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getDataScope } from "@/features/settings/actions"
import { getCurrentProfile } from "@/features/people/profiles"
import { COIN_META } from "@/features/market/crypto"
import {
  resolveInvestmentRates,
  QUANTITY_ASSET_TYPES,
  resolveAssetUnitPrice,
  resolveDualInvestmentLockedValue,
  resolveAssetValuation,
} from "@/features/investments/rules"
import type {
  Account,
  Asset,
  AssetView,
  CryptoPrice,
  DualInvestment,
  DualInvestmentDirection,
  DualInvestmentView,
  ExchangeRate,
  InvestmentAccountSummary,
  InvestmentRates,
  LiveUnitPrice,
  MarketPrice,
} from "@/lib/types"

export async function getScopeUserId(): Promise<string | null> {
  if ((await getDataScope()) !== "mine") return null
  const profile = await getCurrentProfile()
  if (!profile?.id || profile.deleted_at) throw new Error("No se pudo identificar tu sesión")
  return profile.id
}

// ─── FX & prices ─────────────────────────────────────────────────────────────


type InvestmentClient = Awaited<ReturnType<typeof createClient>>

type CryptoPriceMaps = {
  byCoinId: Map<string, CryptoPrice>
  bySymbol: Map<string, CryptoPrice>
}

type MarketPriceMaps = Map<string, MarketPrice>

export type QuoteAsset = Pick<Asset, "type" | "name" | "ticker" | "coin_id" | "current_unit_price_ars" | "current_unit_price_usd">

async function fetchMissingCryptoQuote(asset: QuoteAsset): Promise<LiveUnitPrice | null> {
  const coinId = asset.coin_id || Object.entries(COIN_META).find(([, coin]) => coin.symbol === asset.ticker?.trim().toUpperCase())?.[0]
  if (!coinId) return null
  try {
    const response = await fetch(`https://api.coingecko.com/api/v3/simple/price?ids=${encodeURIComponent(coinId)}&vs_currencies=usd&include_last_updated_at=true`, {
      next: { revalidate: 120 },
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) return null
    const data = await response.json() as Record<string, { usd?: number; last_updated_at?: number }>
    const price = data[coinId]?.usd
    const timestamp = data[coinId]?.last_updated_at
    const recordedAt = typeof timestamp === "number" && Number.isFinite(timestamp) && timestamp > 0 && timestamp < 8640000000000 ? new Date(timestamp * 1000).toISOString() : null
    return typeof price === "number" && Number.isFinite(price) && price > 0 ? { currency: "USD", price, source: "coingecko", recordedAt } : null
  } catch {
    return null
  }
}


function marketPriceKey(assetClass: string, symbol: string): string {
  const normalized = assetClass === "fci" ? symbol.trim().toLowerCase() : symbol.trim().toUpperCase()
  return `${assetClass}:${normalized}`
}


function getCryptoUnitPriceUsd(
  asset: { coin_id: string | null; ticker: string | null },
  prices: CryptoPriceMaps,
): number | null {
  const price = asset.coin_id ? prices.byCoinId.get(asset.coin_id)
    : asset.ticker ? prices.bySymbol.get(asset.ticker.trim().toUpperCase()) : undefined
  return price ? Number(price.price_usd) : null
}


function getMarketUnitPriceArs(asset: QuoteAsset, marketPrices: MarketPriceMaps): number | null {
  // Match FCI by fund name and other listed assets by ticker.
  const symbol = asset.type === "fci" ? asset.name : asset.ticker
  if (!symbol) return null
  const live = marketPrices.get(marketPriceKey(asset.type, symbol))
  return live ? Number(live.price_ars) : null
}

/** Resolve the same normalized latest quote as the portfolio snapshot. */
export async function getAssetUnitPriceDirect(asset: QuoteAsset): Promise<LiveUnitPrice | null> {
  if (!QUANTITY_ASSET_TYPES.includes(asset.type)) return null

  const supabase = await createClient()
  const { data, error } = await supabase.rpc("investment_quote_snapshot", {
    p_type: asset.type, p_name: asset.name, p_ticker: asset.ticker, p_coin_id: asset.coin_id,
  })
  if (error) throw new Error(error.message)
  const quote = data as { crypto: CryptoPrice | null; market: MarketPrice | null } | null
  if (!quote || !("crypto" in quote) || !("market" in quote)) throw new Error("No se pudo consultar la cotización")
  const prices: CryptoPriceMaps = { byCoinId: new Map(), bySymbol: new Map() }
  if (quote.crypto) {
    prices.byCoinId.set(quote.crypto.coin_id, quote.crypto)
    prices.bySymbol.set(quote.crypto.symbol.trim().toUpperCase(), quote.crypto)
  }
  const marketPrices: MarketPriceMaps = new Map()
  if (quote.market) marketPrices.set(marketPriceKey(quote.market.asset_class, quote.market.symbol), quote.market)
  const saved = getAssetUnitPrice(asset, prices, marketPrices)
  return saved ?? (asset.type === "crypto" ? await fetchMissingCryptoQuote(asset) : null)
}


function getAssetUnitPrice(
  asset: QuoteAsset,
  prices: CryptoPriceMaps,
  marketPrices: MarketPriceMaps,
): LiveUnitPrice | null {
  const unit = resolveAssetUnitPrice(asset.type, {
    cryptoPriceUsd: getCryptoUnitPriceUsd(asset, prices),
    marketPriceArs: getMarketUnitPriceArs(asset, marketPrices),
    manualUnitPriceUsd: asset.current_unit_price_usd,
    manualUnitPriceArs: asset.current_unit_price_ars,
  })
  if (!unit) return null
  const crypto = asset.coin_id ? prices.byCoinId.get(asset.coin_id) : prices.bySymbol.get(asset.ticker?.trim().toUpperCase() ?? "")
  const market = marketPrices.get(marketPriceKey(asset.type, asset.type === "fci" ? asset.name : asset.ticker ?? ""))
  return {
    ...unit,
    source: asset.type === "crypto" ? "saved_crypto" : market && Number(market.price_ars) > 0 ? "saved_market" : "manual",
    recordedAt: (asset.type === "crypto" ? crypto?.created_at : market && Number(market.price_ars) > 0 ? market.created_at : null) ?? null,
  }
}


function computeAssetCurrentValue(
  asset: Asset,
  prices: CryptoPriceMaps,
  marketPrices: MarketPriceMaps,
): ReturnType<typeof resolveAssetValuation> {
  return resolveAssetValuation(asset, getAssetUnitPrice(asset, prices, marketPrices))
}

/** Resolve spots here; strike math lives in resolveDualInvestmentLockedValue. */
function computeDualInvestmentLockedValue(
  di: {
    direction: DualInvestmentDirection
    principal_quantity: number
    strike_price: number
    principal_cost_basis_ars: number
    principal_cost_basis_usd: number
    counter_coin_id: string | null
    counter_ticker: string | null
  },
  sourceAsset: { coin_id: string | null; ticker: string | null } | undefined,
  prices: CryptoPriceMaps,
): ReturnType<typeof resolveDualInvestmentLockedValue> {
  return resolveDualInvestmentLockedValue(
    {
      direction: di.direction,
      principalQuantity: Number(di.principal_quantity),
      strikePrice: Number(di.strike_price),
      principalCostBasisArs: Number(di.principal_cost_basis_ars),
      principalCostBasisUsd: Number(di.principal_cost_basis_usd),
    },
    {
      sourceUnitPriceUsd: sourceAsset ? getCryptoUnitPriceUsd(sourceAsset, prices) : null,
      counterUnitPriceUsd: getCryptoUnitPriceUsd(
        { coin_id: di.counter_coin_id, ticker: di.counter_ticker },
        prices,
      ),
    },
  )
}

export function emptyBuckets() {
  return {
    cash_ars: 0, cash_usd: 0,
    cost_ars: 0, cost_usd: 0,
    value_ars: 0, value_usd: 0,
    locked_ars: 0, locked_usd: 0,
    locked_cost_ars: 0, locked_cost_usd: 0,
    realized_proceeds_ars: 0, realized_proceeds_usd: 0,
    realized_cost_ars: 0, realized_cost_usd: 0,
    unpriced_asset_count: 0, unknown_cost_count: 0, unknown_realized_count: 0,
  }
}

// ─── Core derivation ─────────────────────────────────────────────────────────

type InvestmentReadSnapshot = {
  accounts: Account[]
  totals: { account_id: string; cash_ars: number; cash_usd: number; cash_ars_partial: boolean; cash_usd_partial: boolean; future_event_review: boolean; realized_proceeds_ars: number; realized_proceeds_usd: number; realized_cost_ars: number; realized_cost_usd: number; unknown_realized_count: number }[]
  assets: Asset[]
  duals: DualInvestment[]
  crypto_coins: CryptoPrice[]
  crypto_symbols: CryptoPrice[]
  market_quotes: MarketPrice[]
  exchange_rates: ExchangeRate[]
}

type DerivedData = {
  accounts: Account[]
  summaries: Map<string, InvestmentAccountSummary>
  assetsByAccount: Map<string, AssetView[]>
  closedByAccount: Map<string, AssetView[]>
  dualByAccount: Map<string, DualInvestmentView[]>
  dualClosedByAccount: Map<string, DualInvestment[]>
  prices: CryptoPriceMaps
  rates: InvestmentRates
}

export async function deriveInvestmentData(): Promise<DerivedData | { error: string }> {
  return deriveInvestmentDataWithClient(await createClient(), await getScopeUserId())
}

export async function deriveHouseholdInvestmentData(): Promise<DerivedData | { error: string }> {
  const profile = await getCurrentProfile()
  if (!profile || profile.deleted_at) return { error: "No autenticado" }
  if (profile.role !== "admin") return { error: "Solo los administradores pueden consultar valuaciones de todo el hogar" }
  return deriveInvestmentDataWithClient(createAdminClient(), null)
}

async function deriveInvestmentDataWithClient(supabase: InvestmentClient, scopeUserId: string | null): Promise<DerivedData | { error: string }> {

  const { data, error } = await supabase.rpc("investment_read_snapshot", {
    p_mine: scopeUserId !== null, p_account_id: null, p_cash_only: false,
  })
  if (error) return { error: error.message }
  const snapshot = data as InvestmentReadSnapshot | null
  if (!snapshot || !Array.isArray(snapshot.accounts) || !Array.isArray(snapshot.totals)
    || !Array.isArray(snapshot.assets) || !Array.isArray(snapshot.duals)
    || !Array.isArray(snapshot.crypto_coins) || !Array.isArray(snapshot.crypto_symbols)
    || !Array.isArray(snapshot.market_quotes) || !Array.isArray(snapshot.exchange_rates)) {
    return { error: "No se pudo consultar la valuación de las carteras" }
  }
  if (snapshot.totals.some((total) => total.future_event_review !== false)) {
    return { error: "Valuación no disponible: una cartera requiere revisión manual por operaciones futuras o información incompleta" }
  }
  const accounts = snapshot.accounts
  const prices: CryptoPriceMaps = { byCoinId: new Map(), bySymbol: new Map() }
  for (const row of snapshot.crypto_coins) prices.byCoinId.set(row.coin_id, row)
  for (const row of snapshot.crypto_symbols) prices.bySymbol.set(row.symbol.trim().toUpperCase(), row)
  const marketPrices: MarketPriceMaps = new Map()
  for (const row of snapshot.market_quotes) marketPrices.set(marketPriceKey(row.asset_class, row.symbol), row)
  const rates = resolveInvestmentRates(snapshot.exchange_rates)
  if (!rates) throw new Error("No hay cotizaciones válidas de USD Oficial y Cripto")

  const summaries = new Map<string, InvestmentAccountSummary>()
  const assetsByAccount = new Map<string, AssetView[]>()
  const closedByAccount = new Map<string, AssetView[]>()
  const dualByAccount = new Map<string, DualInvestmentView[]>()
  const dualClosedByAccount = new Map<string, DualInvestment[]>()
  for (const account of accounts) {
    summaries.set(account.id, { account, ...emptyBuckets(), asset_count: 0 })
    assetsByAccount.set(account.id, [])
    closedByAccount.set(account.id, [])
    dualByAccount.set(account.id, [])
    dualClosedByAccount.set(account.id, [])
  }

  const totalFields = ["cash_ars", "cash_usd", "realized_proceeds_ars", "realized_proceeds_usd", "realized_cost_ars", "realized_cost_usd", "unknown_realized_count"] as const
  if (snapshot.totals.length !== accounts.length
    || accounts.some((account) => !snapshot.totals.some((total) => total.account_id === account.id))
    || snapshot.totals.some((total) => typeof total.cash_ars_partial !== "boolean" || typeof total.cash_usd_partial !== "boolean" || totalFields.some((field) => total[field] == null || !Number.isFinite(Number(total[field]))))) {
    return { error: "No se pudo consultar el efectivo de las carteras" }
  }
  for (const total of snapshot.totals) {
    const summary = summaries.get(total.account_id)
    if (!summary) continue
    summary.cash_ars = Number(total.cash_ars)
    summary.cash_usd = Number(total.cash_usd)
    summary.cash_ars_partial = total.cash_ars_partial
    summary.cash_usd_partial = total.cash_usd_partial
    summary.realized_proceeds_ars = Number(total.realized_proceeds_ars)
    summary.realized_proceeds_usd = Number(total.realized_proceeds_usd)
    summary.realized_cost_ars = Number(total.realized_cost_ars)
    summary.realized_cost_usd = Number(total.realized_cost_usd)
    summary.unknown_realized_count = Number(total.unknown_realized_count)
  }
  const assetById = new Map(snapshot.assets.map((asset) => [asset.id, asset]))
  const dualData = snapshot.duals

  const lockedQuantityByAsset = new Map<string, number>()
  for (const raw of (dualData ?? []) as DualInvestment[]) {
    if (raw.status !== "pending") {
      dualClosedByAccount.get(raw.account_id)?.push(raw)
      continue
    }
    lockedQuantityByAsset.set(
      raw.source_asset_id,
      (lockedQuantityByAsset.get(raw.source_asset_id) ?? 0) + Number(raw.principal_quantity),
    )

    const sourceAsset = assetById.get(raw.source_asset_id)
    const locked = computeDualInvestmentLockedValue(raw, sourceAsset, prices)
    const dualView = { ...raw, current_value_ars: locked.value_ars ?? 0, current_value_usd: locked.value_usd ?? 0, price_unavailable: locked.price_unavailable }
    dualByAccount.get(raw.account_id)?.push(dualView)

    const s = summaries.get(raw.account_id)
    if (!s) continue
    if (locked.price_unavailable) s.unpriced_asset_count = (s.unpriced_asset_count ?? 0) + 1
    s.value_ars += locked.value_ars ?? 0
    s.value_usd += locked.value_usd ?? 0
    s.locked_ars += locked.value_ars ?? 0
    s.locked_usd += locked.value_usd ?? 0
    s.cost_ars += Number(raw.principal_cost_basis_ars)
    s.cost_usd += Number(raw.principal_cost_basis_usd)
    s.locked_cost_ars += Number(raw.principal_cost_basis_ars)
    s.locked_cost_usd += Number(raw.principal_cost_basis_usd)
    if (raw.cost_basis_known === false) s.unknown_cost_count = (s.unknown_cost_count ?? 0) + 1
  }

  for (const raw of assetById.values()) {
    const value = computeAssetCurrentValue(raw, prices, marketPrices)
    const view: AssetView = {
      ...raw,
      current_value_ars: value.value_ars,
      current_value_usd: value.value_usd,
      price_unavailable: value.price_unavailable,
      live_unit_price: getAssetUnitPrice(raw, prices, marketPrices),
      locked_quantity: lockedQuantityByAsset.get(raw.id) ?? 0,
    }
    if (raw.status === "closed") {
      closedByAccount.get(raw.account_id)?.push(view)
      continue
    }
    assetsByAccount.get(raw.account_id)?.push(view)
    const s = summaries.get(raw.account_id)
    if (!s) continue
    s.cost_ars += Number(raw.cost_basis_ars)
    s.cost_usd += Number(raw.cost_basis_usd)
    s.value_ars += value.value_ars
    s.value_usd += value.value_usd
    s.asset_count += 1
    if (value.price_unavailable) s.unpriced_asset_count = (s.unpriced_asset_count ?? 0) + 1
    if (raw.cost_basis_known === false) s.unknown_cost_count = (s.unknown_cost_count ?? 0) + 1
  }

  return { accounts, summaries, assetsByAccount, closedByAccount, dualByAccount, dualClosedByAccount, prices, rates }
}


export async function getAccountCash(accountId: string): Promise<{ ars: number; usd: number }> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("investment_read_snapshot", { p_mine: false, p_account_id: accountId, p_cash_only: true })
  if (error) throw new Error(error.message)
  const total = (data as { totals?: { account_id: string; cash_ars: number; cash_usd: number; cash_ars_partial: boolean; cash_usd_partial: boolean; future_event_review: boolean }[] } | null)?.totals?.find((row) => row.account_id === accountId)
  if (!total || total.cash_ars == null || total.cash_usd == null || !Number.isFinite(Number(total.cash_ars)) || !Number.isFinite(Number(total.cash_usd))) {
    throw new Error("No se pudo consultar el efectivo de la cartera")
  }
  if (total.future_event_review !== false) {
    throw new Error("La cartera requiere revisión manual por operaciones futuras o información incompleta")
  }
  if (total.cash_ars_partial !== false || total.cash_usd_partial !== false) {
    throw new Error("El efectivo de la cartera es incierto por transferencias sin fecha; corregí las fechas antes de operar")
  }
  return { ars: Number(total.cash_ars), usd: Number(total.cash_usd) }
}
