import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getDataScope } from "@/features/settings/scope"
import { getCurrentProfile } from "@/features/people/profiles"
import { resolveInvestmentRates } from "@/features/investments/valuation-utils"
import { computeAccountCash, isAssetLinkedCardMovement } from "@/features/investments/transfer-utils"
import {
  QUANTITY_ASSET_TYPES,
  resolveAssetUnitPrice,
  resolveDualInvestmentLockedValue,
} from "@/features/investments/valuation-utils"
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
  return profile?.id ?? null
}

// ─── FX & prices ─────────────────────────────────────────────────────────────

/** ARS-per-USD rates (sell side) for client-side display normalization. */
async function getInvestmentRates(useAdmin = false): Promise<InvestmentRates> {
  const supabase = useAdmin ? createAdminClient() : await createClient()
  const { data, error } = await supabase
    .from("exchange_rates")
    .select("rate_type, buy_rate, sell_rate, recorded_at, created_at")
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

async function getCryptoPriceMaps(): Promise<CryptoPriceMaps> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("crypto_prices")
    .select("*")
    .order("created_at", { ascending: false })

  const byCoinId = new Map<string, CryptoPrice>()
  const bySymbol = new Map<string, CryptoPrice>()
  for (const row of (data ?? []) as CryptoPrice[]) {
    if (!byCoinId.has(row.coin_id)) byCoinId.set(row.coin_id, row)
    const sym = row.symbol?.toUpperCase()
    if (sym && !bySymbol.has(sym)) bySymbol.set(sym, row)
  }
  return { byCoinId, bySymbol }
}

type MarketPriceMaps = Map<string, MarketPrice>

/** Latest live price per (asset_class, symbol) — ticker for stock/cedear/bond, fund name for fci. */
async function getMarketPriceMaps(): Promise<MarketPriceMaps> {
  const supabase = await createClient()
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

/** Latest live crypto price for an asset, by coin_id first, ticker as fallback. */
function getCryptoUnitPriceUsd(
  asset: { coin_id: string | null; ticker: string | null },
  prices: CryptoPriceMaps,
): number | null {
  const price =
    (asset.coin_id ? prices.byCoinId.get(asset.coin_id) : undefined) ??
    (asset.ticker ? prices.bySymbol.get(asset.ticker.toUpperCase()) : undefined)
  return price ? Number(price.price_usd) : null
}

/** Precio de mercado sincronizado de un activo bursátil, en ARS. */
function getMarketUnitPriceArs(asset: Asset, marketPrices: MarketPriceMaps): number | null {
  // Los FCI se buscan por nombre de fondo; el resto, por ticker.
  const symbol = asset.type === "fci" ? asset.name : asset.ticker
  if (!symbol) return null
  const live = marketPrices.get(marketPriceKey(asset.type, symbol))
  return live ? Number(live.price_ars) : null
}

/**
 * Escapa los comodines de LIKE para que ilike se comporte como igualdad sin
 * distinguir mayúsculas. Importante en FCI, donde se busca por nombre de fondo
 * y un "%" o "_" en el nombre haría matchear cualquier otro fondo.
 */
function likeLiteral(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`)
}

/**
 * Precio SINCRONIZADO de un solo activo (cripto en USD, bursátiles en ARS),
 * con una consulta acotada en vez del historial completo. Null si no hay fila.
 *
 * No consulta los precios manuales: eso lo decide resolveAssetUnitPrice() a
 * partir del resultado, para que un miss acá no se confunda con "hay un precio
 * manual" y saltee el fallback a los mapas.
 */
async function querySyncedUnitPrice(
  supabase: Awaited<ReturnType<typeof createClient>>,
  asset: Asset,
): Promise<number | null> {
  if (asset.type === "crypto") {
    // Dos consultas secuenciales en vez de un .or(): la sintaxis de filtro de
    // PostgREST se arma por interpolación de strings y un ticker con coma o
    // paréntesis rompería la expresión. La segunda solo corre si la primera
    // no encontró nada, así que el caso normal (coin_id cargado) es una sola.
    if (asset.coin_id) {
      const { data } = await supabase
        .from("crypto_prices")
        .select("price_usd")
        .eq("coin_id", asset.coin_id)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
      if (data) return Number(data.price_usd)
    }
    if (asset.ticker) {
      const { data } = await supabase
        .from("crypto_prices")
        .select("price_usd")
        .ilike("symbol", likeLiteral(asset.ticker))
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
      if (data) return Number(data.price_usd)
    }
    return null
  }

  // Los FCI se buscan por nombre de fondo; el resto, por ticker.
  const symbol = asset.type === "fci" ? asset.name : asset.ticker
  if (!symbol?.trim()) return null
  const { data } = await supabase
    .from("market_prices")
    .select("price_ars")
    .eq("asset_class", asset.type)
    .ilike("symbol", likeLiteral(symbol.trim()))
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle()
  return data ? Number(data.price_ars) : null
}

/**
 * Precio unitario vigente de UN activo, para el camino de escritura.
 *
 * Camino rápido: una consulta acotada al activo. getCryptoPriceMaps() y
 * getMarketPriceMaps() traen el historial entero de precios (tablas append-only
 * que crecen con cada sync), lo cual se justifica al pintar la cartera completa
 * pero no al registrar un solo movimiento.
 *
 * Si la consulta acotada no encuentra precio sincronizado, cae a los mapas.
 * No es redundante: marketPriceKey() normaliza con trim() de ambos lados, así
 * que matchea filas guardadas con espacios alrededor del símbolo — algo que un
 * ilike no puede replicar, porque solo puede recortar el término buscado y no
 * la columna. Los mapas son además lo que usó la vista para decidir si mostrar
 * un precio, así que este fallback garantiza que la escritura nunca sea más
 * estricta que lo que el usuario ya vio en pantalla.
 */
export async function getAssetUnitPriceDirect(asset: Asset): Promise<LiveUnitPrice | null> {
  if (!QUANTITY_ASSET_TYPES.includes(asset.type)) return null

  const supabase = await createClient()
  const synced = await querySyncedUnitPrice(supabase, asset)
  // Solo se corta acá con un precio utilizable. Un 0 (o negativo) no es un
  // precio válido pero tampoco autoriza a devolver null: en los tipos
  // bursátiles todavía queda el precio manual, y esa precedencia vive en los
  // mapas. Con un valor no positivo se sigue de largo al camino completo.
  if (synced != null && synced > 0) {
    return resolveAssetUnitPrice(
      asset.type,
      asset.type === "crypto" ? { cryptoPriceUsd: synced } : { marketPriceArs: synced },
    )
  }

  const [prices, marketPrices] = await Promise.all([getCryptoPriceMaps(), getMarketPriceMaps()])
  return getAssetUnitPrice(asset, prices, marketPrices)
}

/** Precio unitario vigente de un activo, o null si cotiza por valor declarado o no hay precio. */
function getAssetUnitPrice(
  asset: Asset,
  prices: CryptoPriceMaps,
  marketPrices: MarketPriceMaps,
): LiveUnitPrice | null {
  return resolveAssetUnitPrice(asset.type, {
    cryptoPriceUsd: getCryptoUnitPriceUsd(asset, prices),
    marketPriceArs: getMarketUnitPriceArs(asset, marketPrices),
    manualUnitPriceUsd: asset.current_unit_price_usd,
    manualUnitPriceArs: asset.current_unit_price_ars,
  })
}

/** Current value of an open position, placed in its native currency bucket. */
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
  // Sin precio disponible: usar costo como fallback.
  return costFallback
}

/**
 * Conservative value of a pending dual investment's locked principal, so the
 * estimate never exceeds what the strike conversion would actually pay out.
 *
 * Resolves the two live prices the valuation needs — the locked asset's own
 * spot, and (buy_low only) the counterparty's, since a buy_low strike quotes
 * the counterparty rather than the locked asset. The math itself lives in
 * resolveDualInvestmentLockedValue; see there for why the directions are not
 * symmetric.
 */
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

export async function deriveInvestmentData(options?: { useAdmin?: boolean }): Promise<DerivedData | { error: string }> {
  // useAdmin: bypasses the per-user "mine vs. household" data-scope filter — for
  // system-wide background jobs (e.g. the daily valuation snapshot) that must cover
  // every account regardless of which user's session happened to trigger the sync.
  const supabase = options?.useAdmin ? createAdminClient() : await createClient()
  const scopeUserId = options?.useAdmin ? null : await getScopeUserId()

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

  const [prices, marketPrices, rates] = await Promise.all([getCryptoPriceMaps(), getMarketPriceMaps(), getInvestmentRates(options?.useAdmin)])

  if (accountIds.length === 0) {
    return { accounts, summaries, assetsByAccount, closedByAccount, dualByAccount, dualClosedByAccount, prices, rates }
  }

  // Movements (incl. opening) → cash deltas; sells → realized P&L buckets
  const { data: movements, error: movError } = await supabase
    .from("investment_movements")
    .select("account_id, type, asset_id, amount_ars, amount_usd, cost_basis_removed_ars, cost_basis_removed_usd")
    .in("account_id", accountIds)
  if (movError) return { error: movError.message }
  for (const m of movements ?? []) {
    const s = summaries.get(m.account_id as string)
    if (!s) continue
    if (!isAssetLinkedCardMovement(m.type as string, m.asset_id as string | null)) {
      s.cash_ars += Number(m.amount_ars ?? 0)
      s.cash_usd += Number(m.amount_usd ?? 0)
    }
    // Gastar un activo a su valor actual es una disposición como una venta
    // (realiza la ganancia/pérdida), solo que el pago va a un comercio en vez
    // de a efectivo. amount_* se guarda en negativo para el timeline, por eso
    // Math.abs() al sumar al balde de "proceeds" realizados. Un gasto en
    // efectivo (sin asset_id) no dispone de ningún activo, así que no aporta P&L.
    if (m.type === "sell" || (m.type === "expense" && m.asset_id != null)) {
      s.realized_proceeds_ars += Math.abs(Number(m.amount_ars ?? 0))
      s.realized_proceeds_usd += Math.abs(Number(m.amount_usd ?? 0))
      s.realized_cost_ars += Number(m.cost_basis_removed_ars ?? 0)
      s.realized_cost_usd += Number(m.cost_basis_removed_usd ?? 0)
    }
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

  // Dual investments (pending contracts) → sum locked principal quantity per
  // source asset, folded before the assets loop below so locked_quantity is
  // ready to attach to each AssetView in one pass.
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

/** Single-account cash for validation (sufficient funds on buy/withdraw). */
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
