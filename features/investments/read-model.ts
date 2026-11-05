import "server-only"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getDataScope } from "@/features/settings/actions"
import { getCurrentProfile } from "@/features/people/profiles"
import { COIN_META } from "@/features/market/crypto"
import {
  resolveInvestmentRates,
  computeAccountCash,
  investmentRealizedContribution,
  isAssetLinkedCardMovement,
  QUANTITY_ASSET_TYPES,
  resolveAssetUnitPrice,
  resolveDualInvestmentLockedValue,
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
  InvestmentMovement,
  LiveUnitPrice,
  MarketPrice,
} from "@/lib/types"

export async function getScopeUserId(): Promise<string | null> {
  if ((await getDataScope()) !== "mine") return null
  const profile = await getCurrentProfile()
  return profile?.id ?? null
}

// ─── FX & prices ─────────────────────────────────────────────────────────────


type InvestmentClient = Awaited<ReturnType<typeof createClient>>

async function getInvestmentRates(supabase: InvestmentClient): Promise<InvestmentRates> {
  const { data, error } = await supabase
    .from("exchange_rates")
    .select("rate_type, buy_rate, sell_rate, source, recorded_at, created_at")
    .order("recorded_at", { ascending: false })
    .order("created_at", { ascending: false })

  if (error) throw error
  const rates = resolveInvestmentRates((data ?? []) as ExchangeRate[])
  if (!rates) throw new Error("No hay cotizaciones válidas de USD Oficial y Cripto")
  return rates
}

type CryptoPriceMaps = {
  byCoinId: Map<string, CryptoPrice>
  bySymbol: Map<string, CryptoPrice>
}

async function getCryptoPriceMaps(client?: InvestmentClient): Promise<CryptoPriceMaps> {
  const supabase = client ?? await createClient()
  const { data } = await supabase
    .from("crypto_prices")
    .select("*")
    .order("created_at", { ascending: false })

  const byCoinId = new Map<string, CryptoPrice>()
  const bySymbol = new Map<string, CryptoPrice>()
  for (const row of (data ?? []) as CryptoPrice[]) {
    if (!byCoinId.has(row.coin_id)) byCoinId.set(row.coin_id, row)
    const sym = row.symbol?.trim().toUpperCase()
    if (sym && !bySymbol.has(sym)) bySymbol.set(sym, row)
  }
  return { byCoinId, bySymbol }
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


async function getMarketPriceMaps(client?: InvestmentClient): Promise<MarketPriceMaps> {
  const supabase = client ?? await createClient()
  const { data } = await supabase
    .from("market_prices")
    .select("*")
    .order("created_at", { ascending: false })

  const byKey: MarketPriceMaps = new Map()
  for (const row of (data ?? []) as MarketPrice[]) {
    const key = marketPriceKey(row.asset_class, row.symbol)
    if (!byKey.has(key)) byKey.set(key, row)
  }
  return byKey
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

/** Escape LIKE wildcards before an ilike exact-name lookup. */
function likeLiteral(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

/** Fetch one synced quote; manual prices are resolved by the caller. */
async function querySyncedUnitPrice(
  supabase: Awaited<ReturnType<typeof createClient>>,
  asset: QuoteAsset,
): Promise<LiveUnitPrice | null> {
  if (asset.type === "crypto") {
    // Separate filters avoid interpolating ticker punctuation into PostgREST's OR syntax.
    if (asset.coin_id) {
      const { data } = await supabase
        .from("crypto_prices")
        .select("price_usd, created_at")
        .eq("coin_id", asset.coin_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
      if (data) return { currency: "USD", price: Number(data.price_usd), source: "saved_crypto", recordedAt: data.created_at ?? null }
    }
    if (!asset.coin_id && asset.ticker) {
      const { data } = await supabase
        .from("crypto_prices")
        .select("price_usd, created_at")
        .ilike("symbol", likeLiteral(asset.ticker))
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
      if (data) return { currency: "USD", price: Number(data.price_usd), source: "saved_crypto", recordedAt: data.created_at ?? null }
    }
    return null
  }

  // Match FCI by fund name and other listed assets by ticker.
  const symbol = asset.type === "fci" ? asset.name : asset.ticker
  if (!symbol?.trim()) return null
  const { data } = await supabase
    .from("market_prices")
    .select("price_ars, created_at")
    .eq("asset_class", asset.type)
    .ilike("symbol", likeLiteral(symbol.trim()))
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  return data ? { currency: "ARS", price: Number(data.price_ars), source: "saved_market", recordedAt: data.created_at ?? null } : null
}

/** Query one asset first; use price maps when no valid quote is found.
 * Maps also match symbols stored with surrounding spaces. */
export async function getAssetUnitPriceDirect(asset: QuoteAsset): Promise<LiveUnitPrice | null> {
  if (!QUANTITY_ASSET_TYPES.includes(asset.type)) return null

  const supabase = await createClient()
  const synced = await querySyncedUnitPrice(supabase, asset)
  // Invalid synced prices still leave manual-price fallback available.
  if (synced != null && synced.price > 0 && Number.isFinite(synced.price)) return synced

  const [prices, marketPrices] = await Promise.all([getCryptoPriceMaps(), getMarketPriceMaps()])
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
): { value_ars: number; value_usd: number } {
  const costFallback = {
    value_ars: Number(asset.cost_basis_ars),
    value_usd: Number(asset.cost_basis_usd),
  }

  if (asset.type === "real_estate" || asset.type === "hard_asset") {
    const ars = Number(asset.stated_value_ars ?? 0)
    const usd = Number(asset.stated_value_usd ?? 0)
    if (ars || usd) return { value_ars: ars, value_usd: usd }
    return costFallback
  }

  const qty = Number(asset.quantity ?? 0)
  const unit = getAssetUnitPrice(asset, prices, marketPrices)
  if (unit && qty) {
    return unit.currency === "USD"
      ? { value_ars: 0, value_usd: unit.price * qty }
      : { value_ars: unit.price * qty, value_usd: 0 }
  }
  // Fall back to cost when no price is available.
  return costFallback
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
): { value_ars: number; value_usd: number } {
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
  }
}

// ─── Core derivation ─────────────────────────────────────────────────────────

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

  let accountsQuery = supabase
    .from("accounts")
    .select(`*, creator:profiles!accounts_created_by_fkey(full_name, avatar_color)`)
    .eq("type", "investment")
    .order("name", { ascending: true })
  if (scopeUserId) accountsQuery = accountsQuery.eq("created_by", scopeUserId)

  const { data: accountsData, error: accountsError } = await accountsQuery
  if (accountsError) return { error: accountsError.message }

  const accounts = (accountsData ?? []) as Account[]
  const accountIds = accounts.map((a) => a.id)
  const idSet = new Set(accountIds)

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

  const [prices, marketPrices, rates] = await Promise.all([getCryptoPriceMaps(supabase), getMarketPriceMaps(supabase), getInvestmentRates(supabase)])

  if (accountIds.length === 0) {
    return { accounts, summaries, assetsByAccount, closedByAccount, dualByAccount, dualClosedByAccount, prices, rates }
  }

  // Movements (incl. opening) → cash deltas; sells → realized P&L buckets
  const { data: movements, error: movError } = await supabase
    .from("investment_movements")
    .select("account_id, type, asset_id, amount_ars, amount_usd, cost_basis_removed_ars, cost_basis_removed_usd, operation_component")
    .in("account_id", accountIds)
  if (movError) return { error: movError.message }
  for (const m of movements ?? []) {
    const s = summaries.get(m.account_id as string)
    if (!s) continue
    if (!isAssetLinkedCardMovement(m.type as string, m.asset_id as string | null)) {
      s.cash_ars += Number(m.amount_ars ?? 0)
      s.cash_usd += Number(m.amount_usd ?? 0)
    }
    const realized = investmentRealizedContribution(m as InvestmentMovement)
    s.realized_proceeds_ars += realized.realized_proceeds_ars
    s.realized_proceeds_usd += realized.realized_proceeds_usd
    s.realized_cost_ars += realized.realized_cost_ars
    s.realized_cost_usd += realized.realized_cost_usd
  }

  // Transfers touching an investment account → cash deltas (single-currency)
  const { data: transfers, error: txError } = await supabase
    .from("transactions")
    .select("account_id, destination_account_id, amount_ars, amount_usd_oficial")
    .eq("transaction_type", "transfer")
    .eq("is_projected", false)
    .or(
      `account_id.in.(${accountIds.join(",")}),destination_account_id.in.(${accountIds.join(",")})`,
    )
  if (txError) return { error: txError.message }
  for (const t of transfers ?? []) {
    const ars = Number(t.amount_ars ?? 0)
    const usd = Number(t.amount_usd_oficial ?? 0)
    if (t.destination_account_id && idSet.has(t.destination_account_id as string)) {
      const s = summaries.get(t.destination_account_id as string)
      if (s) { s.cash_ars += ars; s.cash_usd += usd }
    }
    if (t.account_id && idSet.has(t.account_id as string)) {
      const s = summaries.get(t.account_id as string)
      if (s) { s.cash_ars -= ars; s.cash_usd -= usd }
    }
  }

  // Assets → cost (deployed) + current value buckets
  const { data: assetsData, error: assetsError } = await supabase
    .from("assets")
    .select(`*, creator:profiles!assets_created_by_fkey(full_name, avatar_color)`)
    .in("account_id", accountIds)
    .order("created_at", { ascending: true })
  if (assetsError) return { error: assetsError.message }

  const assetById = new Map<string, Asset>()
  for (const raw of (assetsData ?? []) as Asset[]) assetById.set(raw.id, raw)

  // Aggregate locked quantities before building asset views.
  const { data: dualData, error: dualError } = await supabase
    .from("dual_investments")
    .select(`
      *,
      creator:profiles!dual_investments_created_by_fkey(full_name, avatar_color),
      source_asset:assets!dual_investments_source_asset_id_fkey(name, ticker, coin_id, created_by),
      settled_asset:assets!dual_investments_settled_asset_id_fkey(name, ticker, coin_id)
    `)
    .in("account_id", accountIds)
    .order("subscribed_at", { ascending: false })
  if (dualError) return { error: dualError.message }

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
    dualByAccount.get(raw.account_id)?.push({ ...raw, current_value_ars: locked.value_ars, current_value_usd: locked.value_usd })

    const s = summaries.get(raw.account_id)
    if (!s) continue
    s.value_ars += locked.value_ars
    s.value_usd += locked.value_usd
    s.locked_ars += locked.value_ars
    s.locked_usd += locked.value_usd
    s.cost_ars += Number(raw.principal_cost_basis_ars)
    s.cost_usd += Number(raw.principal_cost_basis_usd)
    s.locked_cost_ars += Number(raw.principal_cost_basis_ars)
    s.locked_cost_usd += Number(raw.principal_cost_basis_usd)
  }

  for (const raw of assetById.values()) {
    const value = computeAssetCurrentValue(raw, prices, marketPrices)
    const view: AssetView = {
      ...raw,
      current_value_ars: value.value_ars,
      current_value_usd: value.value_usd,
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
  }

  return { accounts, summaries, assetsByAccount, closedByAccount, dualByAccount, dualClosedByAccount, prices, rates }
}


export async function getAccountCash(accountId: string): Promise<{ ars: number; usd: number }> {
  const supabase = await createClient()

  const { data: movements } = await supabase
    .from("investment_movements")
    .select("type, asset_id, amount_ars, amount_usd")
    .eq("account_id", accountId)

  const { data: transfers } = await supabase
    .from("transactions")
    .select("account_id, destination_account_id, amount_ars, amount_usd_oficial")
    .eq("transaction_type", "transfer")
    .eq("is_projected", false)
    .or(`account_id.eq.${accountId},destination_account_id.eq.${accountId}`)

  return computeAccountCash(accountId, movements ?? [], transfers ?? [])
}
