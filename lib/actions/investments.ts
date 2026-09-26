"use server"

import { revalidatePath } from "next/cache"
import { z } from "zod"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getDataScope } from "@/lib/actions/data-scope"
import { getCurrentProfile, getProfileById } from "@/lib/actions/profiles"
import { requestDeletion } from "@/lib/actions/pending-deletions"
import { addCryptoToTracked } from "@/lib/actions/crypto-prices"
import { getMemberPermissions } from "@/lib/actions/member-permissions"
import { getHouseholdTimezone } from "@/lib/actions/settings"
import { resolveEditMode } from "@/lib/permission-utils"
import { logServerError } from "@/lib/server-error-utils"
import { addDaysToDateOnly, getDateOnlyInTZ, normalizeDateOnly } from "@/lib/date-utils"
import {
  buildInvestmentTransferMetadata,
  computeAccountCash,
  isAssetLinkedCardMovement,
} from "@/lib/investment-transfer-utils"
import { PATRIMONIO_ACCOUNT_ID } from "@/lib/constants"
import { toArs, toUsd } from "@/components/activos/constants"
import {
  QUANTITY_ASSET_TYPES,
  resolveAssetUnitPrice,
  resolveDualInvestmentLockedValue,
  resolveMovementAmount,
  type MovementAmount,
} from "@/lib/asset-valuation-utils"
import type {
  Account,
  Asset,
  AssetType,
  AssetView,
  CryptoPrice,
  DualInvestment,
  DualInvestmentDirection,
  DualInvestmentView,
  ExchangeRate,
  InvestmentAccountDetail,
  InvestmentAccountSummary,
  InvestmentHistoryEntry,
  InvestmentOverview,
  InvestmentRates,
  LiveUnitPrice,
  MarketPrice,
  PermissionScope,
  ValuationSnapshotPoint,
} from "@/lib/types"

// Categorías de sistema para transferencias de inversión (migración 20260629000000)
const INVESTMENT_CATEGORY = {
  deposit: "00000000-0000-0000-0000-000000000010", // Transf. a Cta. Inversión
  withdraw: "00000000-0000-0000-0000-000000000011", // Transf. desde Cta. Inversión
  between: "00000000-0000-0000-0000-000000000012", // Transf. entre carteras
} as const

function getErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message
    if (typeof message === "string" && message.trim()) return message
  }
  return fallback
}

function revalidateInvestmentPaths() {
  revalidatePath("/activos")
  revalidatePath("/activos/[id]", "page")
  revalidatePath("/cuentas")
  revalidatePath("/transacciones")
  revalidatePath("/")
}

async function getScopeUserId(): Promise<string | null> {
  if ((await getDataScope()) !== "mine") return null
  const profile = await getCurrentProfile()
  return profile?.id ?? null
}

function getMonthYear(dateStr: string) {
  const [y, m] = dateStr.split("-")
  return { year: Number.parseInt(y, 10), month: Number.parseInt(m, 10) }
}

/**
 * Permiso para mutar directamente un activo (vender/swap/mover/revaluar/editar).
 * Admin: todo. Member: sólo lo propio. Viewer: nada (se bloquea antes).
 * Las eliminaciones resuelven por separado el permiso own: request crea una
 * solicitud, allow llama al RPC de borrado y block rechaza la operación.
 */
function memberOwnsOrAdmin(
  profile: { id: string; role: string },
  createdBy: string | null | undefined,
): boolean {
  return profile.role === "admin" || createdBy === profile.id
}

async function canDirectlyMutateAsset(
  profile: { id: string; role: string },
  createdBy: string | null | undefined,
): Promise<{ allowed: boolean; error?: string }> {
  if (profile.role === "admin") return { allowed: true }
  if (profile.role === "viewer") return { allowed: false, error: "Sin permisos" }

  const ownerProfile = createdBy ? await getProfileById(createdBy) : null
  const scope: PermissionScope = createdBy === profile.id
    ? "own"
    : ownerProfile?.role === "admin"
      ? "others_admin"
      : "others_member"
  const permissions = (await getMemberPermissions()).data ?? []
  const mode = resolveEditMode(profile.id, "asset", permissions, scope)

  if (mode === "allow") return { allowed: true }
  if (mode === "request") {
    return { allowed: false, error: "Esta modificación de activo requiere aprobación del administrador" }
  }
  return { allowed: false, error: "No tenés permiso para modificar este activo" }
}

type InvestmentPermissionResource = "account" | "asset"
type InvestmentDeletionResource = InvestmentPermissionResource | "dual_investment"

type InvestmentDeleteAuthorization =
  | { outcome: "direct" }
  | { outcome: "pending" }
  | { outcome: "denied"; error: string }

async function authorizeInvestmentDeletion(
  profile: { id: string; role: string },
  permissionResource: InvestmentPermissionResource,
  deletionResource: InvestmentDeletionResource,
  resourceId: string,
  ownerId: string | null,
): Promise<InvestmentDeleteAuthorization> {
  if (profile.role === "admin") return { outcome: "direct" }
  if (profile.role !== "member") {
    return { outcome: "denied", error: "Los espectadores no pueden eliminar datos" }
  }

  const ownerProfile = ownerId && ownerId !== profile.id ? await getProfileById(ownerId) : null
  const scope: PermissionScope = ownerId === profile.id
    ? "own"
    : ownerProfile?.role === "admin"
      ? "others_admin"
      : "others_member"
  const permissionsResult = await getMemberPermissions()
  if (!permissionsResult.success) {
    return { outcome: "denied", error: permissionsResult.error ?? "Error al cargar permisos" }
  }

  const mode = resolveEditMode(profile.id, permissionResource, permissionsResult.data ?? [], scope)
  if (scope === "own" && mode === "allow") return { outcome: "direct" }

  if (mode === "request") {
    const result = await requestDeletion(deletionResource, resourceId)
    return result.success
      ? { outcome: "pending" }
      : { outcome: "denied", error: result.error ?? "Error al crear la solicitud" }
  }

  if (mode === "block" && scope === "own") {
    const resourceLabel = permissionResource === "account" ? "carteras" : "activos"
    return { outcome: "denied", error: `Las eliminaciones de ${resourceLabel} están bloqueadas para tu cuenta` }
  }

  return { outcome: "denied", error: "No tenés permiso para solicitar esta eliminación" }
}

async function canMutateInvestmentAccount(
  accountId: string,
  profile: { id: string; role: string },
  options: { allowPatrimonio?: boolean; allowInactive?: boolean } = {},
): Promise<{ allowed: boolean; error?: string }> {
  if (options.allowPatrimonio && accountId === PATRIMONIO_ACCOUNT_ID) {
    return { allowed: true }
  }

  const supabase = await createClient()
  const { data: account, error } = await supabase
    .from("accounts")
    .select("type, created_by, is_active")
    .eq("id", accountId)
    .maybeSingle()

  if (error) return { allowed: false, error: error.message }
  if (!account || account.type !== "investment") {
    return { allowed: false, error: "Cartera de inversión no encontrada" }
  }
  if (!memberOwnsOrAdmin(profile, account.created_by as string | null)) {
    return { allowed: false, error: "No tenés permiso para operar esta cartera" }
  }
  if (!options.allowInactive && account.is_active === false) {
    return { allowed: false, error: "La cartera está cerrada. Reactivala antes de operar." }
  }
  return { allowed: true }
}

/** Provisiona (idempotente) la cartera "Patrimonio" para activos sin plataforma. */
async function ensurePatrimonioAccount(userId: string): Promise<void> {
  const supabase = await createClient()
  await supabase.from("accounts").upsert(
    {
      id: PATRIMONIO_ACCOUNT_ID,
      name: "Patrimonio",
      type: "investment",
      currency: "USD",
      initial_balance: 0,
      initial_balance_date: new Date().toLocaleDateString("en-CA"),
      impacts_balance: false,
      color: "#64748B",
      icon: "gem",
      is_active: true,
      created_by: userId,
      updated_by: userId,
    },
    { onConflict: "id", ignoreDuplicates: true },
  )
}

// ─── FX & prices ─────────────────────────────────────────────────────────────

/** ARS-per-USD rates (sell side) for client-side display normalization. */
async function getInvestmentRates(): Promise<InvestmentRates> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("exchange_rates")
    .select("rate_type, buy_rate, sell_rate, recorded_at, created_at")
    .order("recorded_at", { ascending: false })
    .order("created_at", { ascending: false })

  const latest = new Map<string, ExchangeRate>()
  for (const row of (data ?? []) as ExchangeRate[]) {
    if (!latest.has(row.rate_type)) latest.set(row.rate_type, row)
  }
  const pick = (type: string): number => {
    const r = latest.get(type)
    const v = Number(r?.sell_rate ?? r?.buy_rate ?? 0)
    return v > 0 ? v : 0
  }
  const oficial = pick("usd_oficial") || 1
  const crypto = pick("usd_crypto") || oficial
  const mep = pick("usd_mep") || oficial
  return { oficial, crypto, mep }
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
async function getAssetUnitPriceDirect(asset: Asset): Promise<LiveUnitPrice | null> {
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

function emptyBuckets() {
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

async function deriveInvestmentData(options?: { useAdmin?: boolean }): Promise<DerivedData | { error: string }> {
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

  const [prices, marketPrices, rates] = await Promise.all([getCryptoPriceMaps(), getMarketPriceMaps(), getInvestmentRates()])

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

// ─── Reads ───────────────────────────────────────────────────────────────────

export async function getInvestmentOverview(): Promise<{
  success: boolean
  data?: InvestmentOverview
  error?: string
}> {
  try {
    const derived = await deriveInvestmentData()
    if ("error" in derived) return { success: false, error: derived.error }

    const summaries = derived.accounts.map((a) => derived.summaries.get(a.id)!)
    const total = emptyBuckets()
    let assetCount = 0
    const assets: AssetView[] = []
    const dualInvestments: DualInvestmentView[] = []
    for (const s of summaries) {
      total.cash_ars += s.cash_ars
      total.cash_usd += s.cash_usd
      total.cost_ars += s.cost_ars
      total.cost_usd += s.cost_usd
      total.value_ars += s.value_ars
      total.value_usd += s.value_usd
      total.locked_ars += s.locked_ars
      total.locked_usd += s.locked_usd
      total.locked_cost_ars += s.locked_cost_ars
      total.locked_cost_usd += s.locked_cost_usd
      total.realized_proceeds_ars += s.realized_proceeds_ars
      total.realized_proceeds_usd += s.realized_proceeds_usd
      total.realized_cost_ars += s.realized_cost_ars
      total.realized_cost_usd += s.realized_cost_usd
      assetCount += s.asset_count
      assets.push(...(derived.assetsByAccount.get(s.account.id) ?? []))
      dualInvestments.push(...(derived.dualByAccount.get(s.account.id) ?? []))
    }

    return {
      success: true,
      data: {
        accounts: summaries,
        assets,
        dual_investments: dualInvestments,
        total,
        asset_count: assetCount,
        account_count: summaries.length,
        rates: derived.rates,
      },
    }
  } catch (error: unknown) {
    logServerError("Error building investment overview:", error)
    return { success: false, error: getErrorMessage(error, "Error al cargar inversiones") }
  }
}

export async function getInvestmentAccountDetail(accountId: string): Promise<{
  success: boolean
  data?: InvestmentAccountDetail
  error?: string
}> {
  try {
    const derived = await deriveInvestmentData()
    if ("error" in derived) return { success: false, error: derived.error }

    const summary = derived.summaries.get(accountId)
    if (!summary) return { success: false, error: "Cartera no encontrada" }

    const supabase = await createClient()
    const history: InvestmentHistoryEntry[] = []

    // Internal movements
    const { data: movements, error: movementsError } = await supabase
      .from("investment_movements")
      .select("id, type, amount_ars, amount_usd, movement_date, occurred_at, notes, asset_id, category_id")
      .eq("account_id", accountId)
      .order("movement_date", { ascending: false })
    if (movementsError) return { success: false, error: movementsError.message }
    const openingMovement = movements?.find((movement) => movement.type === "opening")

    const assetNameById = new Map<string, string>()
    for (const a of [...(derived.assetsByAccount.get(accountId) ?? []), ...(derived.closedByAccount.get(accountId) ?? [])]) {
      assetNameById.set(a.id, a.name)
    }

    const categoryIds = Array.from(new Set((movements ?? []).map((m) => m.category_id as string | null).filter((id): id is string => !!id)))
    const categoryNameById = new Map<string, string>()
    if (categoryIds.length > 0) {
      const { data: categoriesData } = await supabase.from("categories").select("id, name").in("id", categoryIds)
      for (const c of categoriesData ?? []) categoryNameById.set(c.id as string, c.name as string)
    }

    for (const m of movements ?? []) {
      history.push({
        id: `mov-${m.id}`,
        kind: "movement",
        type: m.type as string,
        date: m.movement_date as string,
        occurred_at: (m.occurred_at as string) ?? null,
        amount_ars: Number(m.amount_ars ?? 0),
        amount_usd: Number(m.amount_usd ?? 0),
        description: (m.notes as string) ?? null,
        asset_name: m.asset_id ? assetNameById.get(m.asset_id as string) ?? null : null,
        category_name: m.category_id ? categoryNameById.get(m.category_id as string) ?? null : null,
      })
    }

    // Deposits / withdrawals (transfers)
    const { data: transfers } = await supabase
      .from("transactions")
      .select("id, account_id, destination_account_id, amount_ars, amount_usd_oficial, transaction_date, transaction_occurred_at, description")
      .eq("transaction_type", "transfer")
      .eq("is_projected", false)
      .or(`account_id.eq.${accountId},destination_account_id.eq.${accountId}`)
      .order("transaction_date", { ascending: false })

    for (const t of transfers ?? []) {
      const incoming = t.destination_account_id === accountId
      const sign = incoming ? 1 : -1
      history.push({
        id: `tx-${t.id}`,
        kind: "transfer",
        type: incoming ? "deposit" : "withdraw",
        date: t.transaction_date as string,
        occurred_at: (t.transaction_occurred_at as string) ?? null,
        amount_ars: sign * Number(t.amount_ars ?? 0),
        amount_usd: sign * Number(t.amount_usd_oficial ?? 0),
        description: (t.description as string) ?? null,
        asset_name: null,
        category_name: null,
      })
    }

    history.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))

    return {
      success: true,
      data: {
        summary,
        cash_by_account: Object.fromEntries(
          derived.accounts.map((account) => {
            const cash = derived.summaries.get(account.id)!
            return [account.id, { ars: cash.cash_ars, usd: cash.cash_usd }]
          }),
        ),
        opening_cash: {
          ars: Number(openingMovement?.amount_ars ?? 0),
          usd: Number(openingMovement?.amount_usd ?? 0),
        },
        assets: derived.assetsByAccount.get(accountId) ?? [],
        closed_assets: derived.closedByAccount.get(accountId) ?? [],
        dual_investments: derived.dualByAccount.get(accountId) ?? [],
        dual_investments_closed: derived.dualClosedByAccount.get(accountId) ?? [],
        history,
        rates: derived.rates,
      },
    }
  } catch (error: unknown) {
    logServerError("Error building investment account detail:", error)
    return { success: false, error: getErrorMessage(error, "Error al cargar la cartera") }
  }
}

// ─── Valuation snapshots (for "value over time" charts) ────────────────────
// Forward-looking only: one row per (account, day), upserted on every price
// sync so the day's row stays fresh intraday. Unified in ARS/USD using that
// day's own oficial rate (frozen at snapshot time) so the series stays
// internally consistent — never reinterpreted with today's live rate later.

/** Snapshots today's unified valuation for every investment account. Best-effort, cheap (no external calls). */
export async function snapshotInvestmentValuations(): Promise<{ success: boolean; error?: string }> {
  try {
    const derived = await deriveInvestmentData({ useAdmin: true })
    if ("error" in derived) return { success: false, error: derived.error }
    const { summaries, rates } = derived
    if (summaries.size === 0) return { success: true }

    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())
    const rows = Array.from(summaries.values()).map((s) => {
      const totalArs = s.cash_ars + s.value_ars
      const totalUsd = s.cash_usd + s.value_usd
      return {
        account_id: s.account.id,
        recorded_at: today,
        value_ars: toArs(totalArs, totalUsd, rates.oficial),
        value_usd: toUsd(totalArs, totalUsd, rates.oficial),
        cost_ars: toArs(s.cost_ars, s.cost_usd, rates.oficial),
        cost_usd: toUsd(s.cost_ars, s.cost_usd, rates.oficial),
      }
    })

    const admin = createAdminClient()
    const { error } = await admin
      .from("investment_valuation_snapshots")
      .upsert(rows, { onConflict: "account_id,recorded_at" })
    if (error) return { success: false, error: error.message }
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error snapshotting investment valuations:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar snapshot de valuación") }
  }
}

/** Daily valuation series for one account, most recent `days` days. */
export async function getAccountValuationHistory(
  accountId: string,
  days = 90,
): Promise<{ success: boolean; data: ValuationSnapshotPoint[]; error?: string }> {
  try {
    const supabase = await createClient()
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())
    const since = addDaysToDateOnly(today, -days) ?? today

    const { data, error } = await supabase
      .from("investment_valuation_snapshots")
      .select("recorded_at, value_ars, value_usd, cost_ars, cost_usd")
      .eq("account_id", accountId)
      .gte("recorded_at", since)
      .order("recorded_at", { ascending: true })

    if (error) return { success: false, data: [], error: error.message }
    return {
      success: true,
      data: (data ?? []).map((r) => ({
        recorded_at: r.recorded_at as string,
        value_ars: Number(r.value_ars),
        value_usd: Number(r.value_usd),
        cost_ars: Number(r.cost_ars),
        cost_usd: Number(r.cost_usd),
      })),
    }
  } catch (error: unknown) {
    logServerError("Error fetching account valuation history:", error)
    return { success: false, data: [], error: getErrorMessage(error, "Error al obtener historial de valuación") }
  }
}

/** Daily valuation series summed across every investment account the current user can see. */
export async function getPortfolioValuationHistory(
  days = 90,
): Promise<{ success: boolean; data: ValuationSnapshotPoint[]; error?: string }> {
  try {
    const supabase = await createClient()
    const scopeUserId = await getScopeUserId()

    let accountsQuery = supabase.from("accounts").select("id").eq("type", "investment")
    if (scopeUserId) accountsQuery = accountsQuery.eq("created_by", scopeUserId)
    const { data: accountsData, error: accountsError } = await accountsQuery
    if (accountsError) return { success: false, data: [], error: accountsError.message }

    const accountIds = (accountsData ?? []).map((a) => a.id as string)
    if (accountIds.length === 0) return { success: true, data: [] }

    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())
    const since = addDaysToDateOnly(today, -days) ?? today

    const { data, error } = await supabase
      .from("investment_valuation_snapshots")
      .select("recorded_at, value_ars, value_usd, cost_ars, cost_usd")
      .in("account_id", accountIds)
      .gte("recorded_at", since)
      .order("recorded_at", { ascending: true })

    if (error) return { success: false, data: [], error: error.message }

    const byDate = new Map<string, ValuationSnapshotPoint>()
    for (const row of data ?? []) {
      const date = row.recorded_at as string
      const existing = byDate.get(date) ?? { recorded_at: date, value_ars: 0, value_usd: 0, cost_ars: 0, cost_usd: 0 }
      existing.value_ars += Number(row.value_ars)
      existing.value_usd += Number(row.value_usd)
      existing.cost_ars += Number(row.cost_ars)
      existing.cost_usd += Number(row.cost_usd)
      byDate.set(date, existing)
    }

    return {
      success: true,
      data: Array.from(byDate.values()).sort((a, b) => a.recorded_at.localeCompare(b.recorded_at)),
    }
  } catch (error: unknown) {
    logServerError("Error fetching portfolio valuation history:", error)
    return { success: false, data: [], error: getErrorMessage(error, "Error al obtener historial de valuación") }
  }
}

/** Single-account cash for validation (sufficient funds on buy/withdraw). */
async function getAccountCash(accountId: string): Promise<{ ars: number; usd: number }> {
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

// ─── Cash-flow mutations ─────────────────────────────────────────────────────

const cashTransferSchema = z.object({
  investmentAccountId: z.string().uuid(),
  counterpartyAccountId: z.string().uuid(),
  currency: z.enum(["ARS", "USD"]),
  amount: z.number().positive("El monto debe ser mayor a cero"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

async function createTransferTransaction(params: {
  operation: "deposit" | "withdraw" | "between"
  categoryId: string
  originId: string
  destinationId: string
  currency: "ARS" | "USD"
  amount: number
  date: string
  notes: string | null
  userId: string
}): Promise<{ success: boolean; error?: string }> {
  const supabase = await createClient()
  const { month, year } = getMonthYear(params.date)
  const { data: accounts, error: accountsError } = await supabase
    .from("accounts")
    .select("id, name")
    .in("id", [params.originId, params.destinationId])
  if (accountsError) return { success: false, error: accountsError.message }

  const originName = accounts?.find((account) => account.id === params.originId)?.name ?? "Cuenta origen"
  const destinationName = accounts?.find((account) => account.id === params.destinationId)?.name ?? "Cuenta destino"
  const metadata = buildInvestmentTransferMetadata({
    operation: params.operation,
    originName,
    destinationName,
    currency: params.currency,
    amount: params.amount,
    userNotes: params.notes,
  })

  const { error } = await supabase.from("transactions").insert({
    category_id: params.categoryId,
    description: metadata.description,
    amount_ars: params.currency === "ARS" ? params.amount : 0,
    amount_usd_oficial: params.currency === "USD" ? params.amount : 0,
    amount_usd_crypto: 0,
    transaction_type: "transfer",
    is_balance_deducting: false,
    transaction_date: params.date,
    month,
    year,
    notes: metadata.notes,
    account_id: params.originId,
    destination_account_id: params.destinationId,
    created_by: params.userId,
    updated_by: params.userId,
  })
  if (error) return { success: false, error: error.message }
  return { success: true }
}

export async function depositToInvestment(
  input: z.infer<typeof cashTransferSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashTransferSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }

    const permission = await canMutateInvestmentAccount(parsed.data.investmentAccountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const result = await createTransferTransaction({
      operation: "deposit",
      categoryId: INVESTMENT_CATEGORY.deposit,
      originId: parsed.data.counterpartyAccountId,
      destinationId: parsed.data.investmentAccountId,
      currency: parsed.data.currency,
      amount: parsed.data.amount,
      date: parsed.data.date,
      notes: parsed.data.notes ?? null,
      userId: profile.id,
    })
    if (!result.success) return result
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error depositing to investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el depósito") }
  }
}

export async function withdrawFromInvestment(
  input: z.infer<typeof cashTransferSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashTransferSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }

    const permission = await canMutateInvestmentAccount(parsed.data.investmentAccountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const cash = await getAccountCash(parsed.data.investmentAccountId)
    const available = parsed.data.currency === "ARS" ? cash.ars : cash.usd
    if (parsed.data.amount > available + 1e-6) {
      return { success: false, error: `Efectivo insuficiente en la cartera (${parsed.data.currency})` }
    }

    const result = await createTransferTransaction({
      operation: "withdraw",
      categoryId: INVESTMENT_CATEGORY.withdraw,
      originId: parsed.data.investmentAccountId,
      destinationId: parsed.data.counterpartyAccountId,
      currency: parsed.data.currency,
      amount: parsed.data.amount,
      date: parsed.data.date,
      notes: parsed.data.notes ?? null,
      userId: profile.id,
    })
    if (!result.success) return result
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error withdrawing from investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el retiro") }
  }
}

const cashCardSchema = z.object({
  accountId: z.string().uuid(),
  currency: z.enum(["ARS", "USD"]),
  amount: z.number().positive("El monto debe ser mayor a cero"),
  categoryId: z.string().uuid(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

/**
 * Gasto con tarjeta virtual pagado con el efectivo sin desplegar de la
 * cartera (ej. saldo ARS/USD de Binance que no está convertido a cripto).
 * A diferencia de registerAssetExpense, sí descuenta el efectivo derivado de
 * la cartera — no hay un activo puntual involucrado, así que es un simple
 * insert (no requiere la RPC atómica que sí usan las operaciones sobre activos).
 */
export async function registerCashExpense(
  input: z.infer<typeof cashCardSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashCardSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const cash = await getAccountCash(d.accountId)
    const available = d.currency === "ARS" ? cash.ars : cash.usd
    if (d.amount > available + 1e-6) {
      return { success: false, error: `Efectivo insuficiente en la cartera (${d.currency})` }
    }

    const supabase = await createClient()
    const { error } = await supabase.from("investment_movements").insert({
      account_id: d.accountId,
      type: "expense",
      asset_id: null,
      amount_ars: d.currency === "ARS" ? -d.amount : 0,
      amount_usd: d.currency === "USD" ? -d.amount : 0,
      category_id: d.categoryId,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error registering cash expense:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el gasto") }
  }
}

/**
 * Ingreso (cashback) acreditado como efectivo sin desplegar en la cartera,
 * sin pasar por una posición puntual. Simple insert, igual que un depósito.
 */
export async function registerCashIncome(
  input: z.infer<typeof cashCardSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = cashCardSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const supabase = await createClient()
    const { error } = await supabase.from("investment_movements").insert({
      account_id: d.accountId,
      type: "income",
      asset_id: null,
      amount_ars: d.currency === "ARS" ? d.amount : 0,
      amount_usd: d.currency === "USD" ? d.amount : 0,
      category_id: d.categoryId,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error registering cash income:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el ingreso") }
  }
}

const transferBetweenSchema = z.object({
  fromAccountId: z.string().uuid(),
  toAccountId: z.string().uuid(),
  currency: z.enum(["ARS", "USD"]),
  amount: z.number().positive("El monto debe ser mayor a cero"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function transferBetweenInvestmentAccounts(
  input: z.infer<typeof transferBetweenSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = transferBetweenSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data
    if (d.fromAccountId === d.toAccountId) {
      return { success: false, error: "Elegí carteras de origen y destino distintas" }
    }

    const [fromPermission, toPermission] = await Promise.all([
      canMutateInvestmentAccount(d.fromAccountId, profile),
      canMutateInvestmentAccount(d.toAccountId, profile),
    ])
    if (!fromPermission.allowed) return { success: false, error: fromPermission.error }
    if (!toPermission.allowed) return { success: false, error: toPermission.error }

    const cash = await getAccountCash(d.fromAccountId)
    const available = d.currency === "ARS" ? cash.ars : cash.usd
    if (d.amount > available + 1e-6) {
      return { success: false, error: `Efectivo insuficiente en la cartera de origen (${d.currency})` }
    }

    // Categoría "Transf. entre carteras" (links origen y destino = investment).
    const result = await createTransferTransaction({
      operation: "between",
      categoryId: INVESTMENT_CATEGORY.between,
      originId: d.fromAccountId,
      destinationId: d.toAccountId,
      currency: d.currency,
      amount: d.amount,
      date: d.date,
      notes: d.notes ?? null,
      userId: profile.id,
    })
    if (!result.success) return result
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error transferring between carteras:", error)
    return { success: false, error: getErrorMessage(error, "Error al transferir entre carteras") }
  }
}

// ─── Opening cash ────────────────────────────────────────────────────────────

const openingCashSchema = z.object({
  accountId: z.string().uuid(),
  amountArs: z.number().finite().nonnegative("El efectivo ARS no puede ser negativo"),
  amountUsd: z.number().finite().nonnegative("El efectivo USD no puede ser negativo"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida").optional(),
})

export async function setInvestmentOpeningCash(params: {
  accountId: string
  amountArs: number
  amountUsd: number
  date?: string
}): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }

    const parsed = openingCashSchema.safeParse(params)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const supabase = await createClient()
    const { data: existing } = await supabase
      .from("investment_movements")
      .select("id")
      .eq("account_id", d.accountId)
      .eq("type", "opening")
      .maybeSingle()

    const payload = {
      account_id: d.accountId,
      type: "opening" as const,
      amount_ars: d.amountArs,
      amount_usd: d.amountUsd,
      movement_date: d.date,
      created_by: profile.id,
    }

    if (existing) {
      const { error } = await supabase
        .from("investment_movements")
        .update({ amount_ars: d.amountArs, amount_usd: d.amountUsd })
        .eq("id", existing.id)
      if (error) return { success: false, error: error.message }
    } else if (d.amountArs !== 0 || d.amountUsd !== 0) {
      const { error } = await supabase.from("investment_movements").insert(payload)
      if (error) return { success: false, error: error.message }
    }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error setting opening cash:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el efectivo inicial") }
  }
}

// ─── Asset mutations ─────────────────────────────────────────────────────────

const assetBaseSchema = z.object({
  accountId: z.string().uuid(),
  type: z.enum(["crypto", "stock", "cedear", "bond", "fci", "real_estate", "hard_asset"]),
  name: z.string().trim().min(1, "El nombre es obligatorio").max(120),
  ticker: z.string().trim().max(30).nullable().optional(),
  coinId: z.string().trim().max(80).nullable().optional(),
  coinSymbol: z.string().trim().max(30).nullable().optional(),
  coinName: z.string().trim().max(120).nullable().optional(),
  quantity: z.number().nonnegative().nullable().optional(),
  costCurrency: z.enum(["ARS", "USD"]),
  costAmount: z.number().nonnegative(),
  currentUnitPriceArs: z.number().nonnegative().nullable().optional(),
  currentUnitPriceUsd: z.number().nonnegative().nullable().optional(),
  statedValueArs: z.number().nonnegative().nullable().optional(),
  statedValueUsd: z.number().nonnegative().nullable().optional(),
  cedearRatio: z.number().positive().nullable().optional(),
  notes: z.string().trim().max(2000).nullable().optional(),
  openedAt: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  funding: z.enum(["cash", "external"]),
})

export async function createAsset(
  input: z.infer<typeof assetBaseSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = assetBaseSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    // Activos sin plataforma (inmuebles, físicos, coleccionables) → cartera Patrimonio.
    if (d.accountId === PATRIMONIO_ACCOUNT_ID) {
      await ensurePatrimonioAccount(profile.id)
    }

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const costArs = d.costCurrency === "ARS" ? d.costAmount : 0
    const costUsd = d.costCurrency === "USD" ? d.costAmount : 0

    // Chequeo de plausibilidad: si se conoce el precio de mercado actual (misma moneda
    // que el costo), el costo por unidad no debería desviarse en órdenes de magnitud.
    // Detecta errores de tipeo/moneda como un costo pesos-escala cargado en el campo USD.
    if (d.quantity && d.quantity > 0) {
      const referencePrice = d.costCurrency === "ARS" ? d.currentUnitPriceArs : d.currentUnitPriceUsd
      if (referencePrice && referencePrice > 0) {
        const costPerUnit = d.costAmount / d.quantity
        const ratio = costPerUnit / referencePrice
        if (ratio > 20 || ratio < 0.05) {
          return {
            success: false,
            error: `El costo por unidad (${costPerUnit.toFixed(2)} ${d.costCurrency}) difiere demasiado del precio de mercado actual (${referencePrice.toFixed(2)} ${d.costCurrency}). Revisá la moneda y el monto ingresado.`,
          }
        }
      }
    }

    // Validar efectivo suficiente para compras financiadas con caja.
    if (d.funding === "cash") {
      const cash = await getAccountCash(d.accountId)
      const available = d.costCurrency === "ARS" ? cash.ars : cash.usd
      if (d.costAmount > available + 1e-6) {
        return { success: false, error: `Efectivo insuficiente en la cartera (${d.costCurrency})` }
      }
    }

    // Auto-tracking de cripto desconocida.
    if (d.type === "crypto" && d.coinId && d.coinSymbol) {
      await addCryptoToTracked(d.coinId, d.coinSymbol, d.coinName ?? d.coinSymbol)
    }

    const supabase = await createClient()

    // Promedio ponderado: fusionar en una posición abierta existente del mismo activo.
    let mergeTarget: Asset | null = null
    if (QUANTITY_ASSET_TYPES.includes(d.type)) {
      let mergeQuery = supabase
        .from("assets")
        .select("*")
        .eq("account_id", d.accountId)
        .eq("type", d.type)
        .eq("status", "open")
        .limit(1)
      mergeQuery = d.type === "crypto" && d.coinId
        ? mergeQuery.eq("coin_id", d.coinId)
        : mergeQuery.eq("ticker", d.ticker ?? "")
      const { data: found } = await mergeQuery.maybeSingle()
      mergeTarget = (found as Asset) ?? null
      // No fusionar en una posición ajena: crear una nueva propia.
      if (mergeTarget && !memberOwnsOrAdmin(profile, mergeTarget.created_by)) mergeTarget = null
    }

    const movement = d.funding === "cash"
      ? {
          account_id: d.accountId,
          type: "buy",
          amount_ars: d.costCurrency === "ARS" ? -costArs : 0,
          amount_usd: d.costCurrency === "USD" ? -costUsd : 0,
          quantity_delta: d.quantity ?? null,
          movement_date: d.openedAt,
          created_by: profile.id,
        }
      : null

    let assetPayload: Record<string, unknown>
    if (mergeTarget) {
      assetPayload = {
        id: mergeTarget.id,
        quantity: Number(mergeTarget.quantity ?? 0) + Number(d.quantity ?? 0),
        cost_basis_ars: Number(mergeTarget.cost_basis_ars) + costArs,
        cost_basis_usd: Number(mergeTarget.cost_basis_usd) + costUsd,
        current_unit_price_ars: d.currentUnitPriceArs ?? null,
        current_unit_price_usd: d.currentUnitPriceUsd ?? null,
        updated_by: profile.id,
      }
    } else {
      assetPayload = {
        account_id: d.accountId,
        type: d.type,
        name: d.name,
        ticker: d.ticker ?? null,
        coin_id: d.coinId ?? null,
        quantity: d.quantity ?? null,
        cost_basis_ars: costArs,
        cost_basis_usd: costUsd,
        stated_value_ars: d.statedValueArs ?? null,
        stated_value_usd: d.statedValueUsd ?? null,
        current_unit_price_ars: d.currentUnitPriceArs ?? null,
        current_unit_price_usd: d.currentUnitPriceUsd ?? null,
        cedear_ratio: d.cedearRatio ?? null,
        status: "open",
        notes: d.notes ?? null,
        opened_at: d.openedAt,
        created_by: profile.id,
      }
    }

    const { error } = await supabase.rpc("apply_asset_change", {
      p_asset: assetPayload,
      p_movement: movement,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error creating asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el activo") }
  }
}

const sellSchema = z.object({
  assetId: z.string().uuid(),
  quantitySold: z.number().positive().nullable().optional(),
  proceedsCurrency: z.enum(["ARS", "USD"]),
  proceedsAmount: z.number().nonnegative(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function sellAsset(
  input: z.infer<typeof sellSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = sellSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: asset } = await supabase.from("assets").select("*").eq("id", d.assetId).maybeSingle()
    if (!asset) return { success: false, error: "Activo no encontrado" }
    if ((asset as Asset).status === "closed") return { success: false, error: "La posición ya está cerrada" }

    const a = asset as Asset
    const assetPermission = await canDirectlyMutateAsset(profile, a.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(a.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }
    const hasQuantity = a.quantity !== null && QUANTITY_ASSET_TYPES.includes(a.type)
    const totalQty = Number(a.quantity ?? 0)
    const qtySold = hasQuantity ? Number(d.quantitySold ?? totalQty) : totalQty

    if (hasQuantity && qtySold > totalQty + 1e-9) {
      return { success: false, error: "No podés vender más cantidad de la que tenés" }
    }

    const fraction = hasQuantity && totalQty > 0 ? Math.min(1, qtySold / totalQty) : 1
    const costRemovedArs = Number(a.cost_basis_ars) * fraction
    const costRemovedUsd = Number(a.cost_basis_usd) * fraction
    const close = !hasQuantity || fraction >= 1 - 1e-9
    const newQty = hasQuantity ? Math.max(0, totalQty - qtySold) : 0

    const assetPayload = {
      id: a.id,
      quantity: close ? 0 : newQty,
      cost_basis_ars: close ? 0 : Number(a.cost_basis_ars) - costRemovedArs,
      cost_basis_usd: close ? 0 : Number(a.cost_basis_usd) - costRemovedUsd,
      status: close ? "closed" : "open",
      closed_at: close ? d.date : null,
      updated_by: profile.id,
    }

    const movement = {
      account_id: a.account_id,
      type: "sell",
      amount_ars: d.proceedsCurrency === "ARS" ? d.proceedsAmount : 0,
      amount_usd: d.proceedsCurrency === "USD" ? d.proceedsAmount : 0,
      quantity_delta: hasQuantity ? -qtySold : null,
      cost_basis_removed_ars: costRemovedArs,
      cost_basis_removed_usd: costRemovedUsd,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    }

    const { error } = await supabase.rpc("apply_asset_change", {
      p_asset: assetPayload,
      p_movement: movement,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error selling asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar la venta") }
  }
}

const assetExpenseSchema = z.object({
  assetId: z.string().uuid(),
  quantitySpent: z.number().positive(),
  // Opcionales: si no vienen, el monto se deriva de cantidad × precio en vivo.
  // Sirven como override cuando la operación se liquidó a un precio distinto al spot.
  spendCurrency: z.enum(["ARS", "USD"]).nullable().optional(),
  spendAmount: z.number().nonnegative().nullable().optional(),
  categoryId: z.string().uuid(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

/**
 * Gasto con tarjeta virtual: gasta una porción de una posición (ej. USDT/BTC en
 * un Nexo/Binance card) sin que el efectivo de la cartera se vea afectado — el
 * valor sale hacia un comercio externo, no hacia el pool de caja propio.
 */
export async function registerAssetExpense(
  input: z.infer<typeof assetExpenseSchema>,
): Promise<{
  success: boolean
  error?: string
  amount?: MovementAmount
  /** El cliente debe revelar los campos de monto: no hubo precio para derivarlo. */
  needsManualAmount?: boolean
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = assetExpenseSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: asset } = await supabase.from("assets").select("*").eq("id", d.assetId).maybeSingle()
    if (!asset) return { success: false, error: "Activo no encontrado" }
    const a = asset as Asset
    if (a.status === "closed") return { success: false, error: "La posición ya está cerrada" }
    if (a.quantity === null || !QUANTITY_ASSET_TYPES.includes(a.type)) {
      return { success: false, error: "Este tipo de activo no admite gastos parciales" }
    }

    const assetPermission = await canDirectlyMutateAsset(profile, a.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(a.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const totalQty = Number(a.quantity ?? 0)
    if (d.quantitySpent > totalQty + 1e-9) {
      return { success: false, error: "No podés gastar más cantidad de la que tenés" }
    }

    // Monto fiat: override manual si vino, si no cantidad × precio en vivo.
    const override =
      d.spendCurrency != null && d.spendAmount != null
        ? { currency: d.spendCurrency, amount: d.spendAmount }
        : null
    const spend = resolveMovementAmount(
      d.quantitySpent,
      await getAssetUnitPriceDirect(a),
      override,
    )
    if (!spend) {
      return {
        success: false,
        error: "Sin cotización sincronizada para este activo. Ingresá el monto del gasto a mano.",
        needsManualAmount: true,
      }
    }

    const fraction = totalQty > 0 ? Math.min(1, d.quantitySpent / totalQty) : 1
    const costRemovedArs = Number(a.cost_basis_ars) * fraction
    const costRemovedUsd = Number(a.cost_basis_usd) * fraction
    const close = fraction >= 1 - 1e-9
    const newQty = Math.max(0, totalQty - d.quantitySpent)

    const assetPayload = {
      id: a.id,
      quantity: close ? 0 : newQty,
      cost_basis_ars: close ? 0 : Number(a.cost_basis_ars) - costRemovedArs,
      cost_basis_usd: close ? 0 : Number(a.cost_basis_usd) - costRemovedUsd,
      status: close ? "closed" : "open",
      closed_at: close ? d.date : null,
      updated_by: profile.id,
    }

    const movement = {
      account_id: a.account_id,
      type: "expense",
      amount_ars: spend.currency === "ARS" ? -spend.amount : 0,
      amount_usd: spend.currency === "USD" ? -spend.amount : 0,
      quantity_delta: -d.quantitySpent,
      cost_basis_removed_ars: costRemovedArs,
      cost_basis_removed_usd: costRemovedUsd,
      category_id: d.categoryId,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    }

    const { error } = await supabase.rpc("apply_asset_change", {
      p_asset: assetPayload,
      p_movement: movement,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    // Se devuelve el monto efectivamente registrado: cuando se deriva del
    // precio en vivo puede diferir del estimado que vio el cliente si hubo un
    // sync entremedio, así que la UI muestra el valor real, no el previsto.
    return { success: true, amount: spend }
  } catch (error: unknown) {
    logServerError("Error registering asset expense:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el gasto") }
  }
}

const assetIncomeSchema = z.object({
  assetId: z.string().uuid(),
  quantityReceived: z.number().positive(),
  // Opcionales: si no vienen, el valor se deriva de cantidad × precio en vivo.
  valueCurrency: z.enum(["ARS", "USD"]).nullable().optional(),
  valueAmount: z.number().nonnegative().nullable().optional(),
  categoryId: z.string().uuid(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

/**
 * Ingreso (cashback) de tarjeta virtual: acredita cantidad a una posición ya
 * existente sin costo agregado (unidades "gratis") ni impacto en el efectivo
 * de la cartera — a diferencia de una compra, no sale caja de la cartera.
 */
export async function registerAssetIncome(
  input: z.infer<typeof assetIncomeSchema>,
): Promise<{
  success: boolean
  error?: string
  amount?: MovementAmount
  /** El cliente debe revelar los campos de monto: no hubo precio para derivarlo. */
  needsManualAmount?: boolean
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = assetIncomeSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: asset } = await supabase.from("assets").select("*").eq("id", d.assetId).maybeSingle()
    if (!asset) return { success: false, error: "Activo no encontrado" }
    const a = asset as Asset
    if (a.status === "closed") return { success: false, error: "La posición ya está cerrada" }
    if (a.quantity === null || !QUANTITY_ASSET_TYPES.includes(a.type)) {
      return { success: false, error: "Este tipo de activo no admite ingresos parciales" }
    }

    const assetPermission = await canDirectlyMutateAsset(profile, a.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(a.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    // Valor fiat acreditado: override manual si vino, si no cantidad × precio en vivo.
    const override =
      d.valueCurrency != null && d.valueAmount != null
        ? { currency: d.valueCurrency, amount: d.valueAmount }
        : null
    const value = resolveMovementAmount(
      d.quantityReceived,
      await getAssetUnitPriceDirect(a),
      override,
    )
    if (!value) {
      return {
        success: false,
        error: "Sin cotización sincronizada para este activo. Ingresá el valor recibido a mano.",
        needsManualAmount: true,
      }
    }

    const assetPayload = {
      id: a.id,
      quantity: Number(a.quantity ?? 0) + d.quantityReceived,
      updated_by: profile.id,
    }

    const movement = {
      account_id: a.account_id,
      type: "income",
      amount_ars: value.currency === "ARS" ? value.amount : 0,
      amount_usd: value.currency === "USD" ? value.amount : 0,
      quantity_delta: d.quantityReceived,
      category_id: d.categoryId,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    }

    const { error } = await supabase.rpc("apply_asset_change", {
      p_asset: assetPayload,
      p_movement: movement,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    // Ver la nota en registerAssetExpense: se devuelve el valor real registrado.
    return { success: true, amount: value }
  } catch (error: unknown) {
    logServerError("Error registering asset income:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el ingreso") }
  }
}

export async function revalueAsset(params: {
  assetId: string
  currentUnitPriceArs?: number | null
  currentUnitPriceUsd?: number | null
  statedValueArs?: number | null
  statedValueUsd?: number | null
}): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }

    const supabase = await createClient()
    const { data: existing } = await supabase.from("assets").select("created_by, account_id").eq("id", params.assetId).maybeSingle()
    if (!existing) return { success: false, error: "Activo no encontrado" }
    const assetPermission = await canDirectlyMutateAsset(profile, existing.created_by as string | null)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(existing.account_id as string, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const { error } = await supabase
      .from("assets")
      .update({
        current_unit_price_ars: params.currentUnitPriceArs ?? null,
        current_unit_price_usd: params.currentUnitPriceUsd ?? null,
        stated_value_ars: params.statedValueArs ?? null,
        stated_value_usd: params.statedValueUsd ?? null,
        updated_by: profile.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", params.assetId)
    if (error) return { success: false, error: error.message }

    // Historial de valuación (movimiento sin efecto sobre el efectivo: monto 0).
    const parts: string[] = []
    if (params.currentUnitPriceUsd != null) parts.push(`Precio US$${params.currentUnitPriceUsd}`)
    if (params.currentUnitPriceArs != null) parts.push(`Precio $${params.currentUnitPriceArs}`)
    if (params.statedValueUsd != null) parts.push(`Valor US$${params.statedValueUsd}`)
    if (params.statedValueArs != null) parts.push(`Valor $${params.statedValueArs}`)
    await supabase.from("investment_movements").insert({
      account_id: existing.account_id,
      type: "valuation",
      asset_id: params.assetId,
      amount_ars: 0,
      amount_usd: 0,
      notes: parts.join(" · ") || "Revaluación",
      created_by: profile.id,
    })

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error revaluing asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al revaluar el activo") }
  }
}

export async function updateAsset(params: {
  assetId: string
  name?: string
  ticker?: string | null
  notes?: string | null
  cedearRatio?: number | null
}): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }

    const supabase = await createClient()
    const { data: existing } = await supabase.from("assets").select("created_by, account_id").eq("id", params.assetId).maybeSingle()
    if (!existing) return { success: false, error: "Activo no encontrado" }
    const assetPermission = await canDirectlyMutateAsset(profile, existing.created_by as string | null)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(existing.account_id as string, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const update: Record<string, unknown> = { updated_by: profile.id, updated_at: new Date().toISOString() }
    if (params.name !== undefined) update.name = params.name
    if (params.ticker !== undefined) update.ticker = params.ticker
    if (params.notes !== undefined) update.notes = params.notes
    if (params.cedearRatio !== undefined) update.cedear_ratio = params.cedearRatio

    const { error } = await supabase.from("assets").update(update).eq("id", params.assetId)
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error updating asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al actualizar el activo") }
  }
}

// ─── Conversion (ARS ↔ USD inside a cartera) ─────────────────────────────────

const convertSchema = z.object({
  accountId: z.string().uuid(),
  fromCurrency: z.enum(["ARS", "USD"]),
  toCurrency: z.enum(["ARS", "USD"]),
  amountFrom: z.number().positive("El monto debe ser mayor a cero"),
  amountTo: z.number().positive("El monto recibido debe ser mayor a cero"),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function convertCash(
  input: z.infer<typeof convertSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = convertSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data
    if (d.fromCurrency === d.toCurrency) {
      return { success: false, error: "Las monedas de origen y destino deben ser distintas" }
    }

    const permission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!permission.allowed) return { success: false, error: permission.error }

    const cash = await getAccountCash(d.accountId)
    const available = d.fromCurrency === "ARS" ? cash.ars : cash.usd
    if (d.amountFrom > available + 1e-6) {
      return { success: false, error: `Efectivo insuficiente en la cartera (${d.fromCurrency})` }
    }

    const amountArs = d.fromCurrency === "ARS" ? -d.amountFrom : d.amountTo
    const amountUsd = d.fromCurrency === "USD" ? -d.amountFrom : d.amountTo

    const supabase = await createClient()
    const { error } = await supabase.from("investment_movements").insert({
      account_id: d.accountId,
      type: "conversion",
      amount_ars: amountArs,
      amount_usd: amountUsd,
      movement_date: d.date,
      notes: d.notes ?? null,
      created_by: profile.id,
    })
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error converting cash:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar la conversión") }
  }
}

// ─── Asset mobility (swap within cartera / move across carteras) ─────────────

async function findOpenAsset(
  supabase: Awaited<ReturnType<typeof createClient>>,
  accountId: string,
  type: AssetType,
  coinId: string | null,
  ticker: string | null,
): Promise<Asset | null> {
  let q = supabase
    .from("assets")
    .select("*")
    .eq("account_id", accountId)
    .eq("type", type)
    .eq("status", "open")
    .limit(1)
  if (type === "crypto" && coinId) q = q.eq("coin_id", coinId)
  else if (ticker) q = q.eq("ticker", ticker)
  else return null
  const { data } = await q.maybeSingle()
  return (data as Asset) ?? null
}

/** Estado absoluto del activo origen tras retirarle una porción. */
function reducedSourcePayload(asset: Asset, fraction: number, qtySold: number, userId: string, date: string) {
  const close = fraction >= 1 - 1e-9
  const totalQty = Number(asset.quantity ?? 0)
  return {
    id: asset.id,
    account_id: asset.account_id,
    quantity: close ? 0 : Math.max(0, totalQty - qtySold),
    cost_basis_ars: close ? 0 : Number(asset.cost_basis_ars) * (1 - fraction),
    cost_basis_usd: close ? 0 : Number(asset.cost_basis_usd) * (1 - fraction),
    status: close ? "closed" : "open",
    closed_at: close ? date : null,
    updated_by: userId,
  }
}

const swapSchema = z.object({
  fromAssetId: z.string().uuid(),
  quantityFrom: z.number().positive(),
  // destino: cripto nueva o ticker/tipo
  toType: z.enum(["crypto", "stock", "cedear", "bond", "fci"]),
  toName: z.string().trim().min(1).max(120),
  toTicker: z.string().trim().max(30).nullable().optional(),
  toCoinId: z.string().trim().max(80).nullable().optional(),
  toCoinSymbol: z.string().trim().max(30).nullable().optional(),
  toCoinName: z.string().trim().max(120).nullable().optional(),
  quantityTo: z.number().positive(),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function swapAsset(
  input: z.infer<typeof swapSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = swapSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: fromRaw } = await supabase.from("assets").select("*").eq("id", d.fromAssetId).maybeSingle()
    if (!fromRaw) return { success: false, error: "Activo de origen no encontrado" }
    const from = fromRaw as Asset
    const assetPermission = await canDirectlyMutateAsset(profile, from.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(from.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }
    if (from.status === "closed") return { success: false, error: "La posición de origen está cerrada" }

    const totalQty = Number(from.quantity ?? 0)
    if (totalQty <= 0) return { success: false, error: "La posición de origen no tiene cantidad" }
    if (d.quantityFrom > totalQty + 1e-9) return { success: false, error: "No podés intercambiar más de lo que tenés" }

    const fraction = Math.min(1, d.quantityFrom / totalQty)
    const costMovedArs = Number(from.cost_basis_ars) * fraction
    const costMovedUsd = Number(from.cost_basis_usd) * fraction

    if (d.toType === "crypto" && d.toCoinId && d.toCoinSymbol) {
      await addCryptoToTracked(d.toCoinId, d.toCoinSymbol, d.toCoinName ?? d.toCoinSymbol)
    }

    const foundTarget = await findOpenAsset(supabase, from.account_id, d.toType, d.toCoinId ?? null, d.toTicker ?? null)
    const target = foundTarget && memberOwnsOrAdmin(profile, foundTarget.created_by) ? foundTarget : null
    const toPayload = target
      ? {
          id: target.id,
          account_id: from.account_id,
          quantity: Number(target.quantity ?? 0) + d.quantityTo,
          cost_basis_ars: Number(target.cost_basis_ars) + costMovedArs,
          cost_basis_usd: Number(target.cost_basis_usd) + costMovedUsd,
          updated_by: profile.id,
        }
      : {
          account_id: from.account_id,
          type: d.toType,
          name: d.toName,
          ticker: d.toTicker ?? null,
          coin_id: d.toCoinId ?? null,
          quantity: d.quantityTo,
          cost_basis_ars: costMovedArs,
          cost_basis_usd: costMovedUsd,
          opened_at: d.date,
          created_by: profile.id,
          updated_by: profile.id,
        }

    const { error } = await supabase.rpc("apply_asset_swap", {
      p_from: reducedSourcePayload(from, fraction, d.quantityFrom, profile.id, d.date),
      p_to: toPayload,
      p_movement: {
        account_id: from.account_id,
        quantity_delta: -d.quantityFrom,
        counter_quantity_delta: d.quantityTo,
        movement_date: d.date,
        notes: d.notes ?? null,
        created_by: profile.id,
      },
    })
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error swapping asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al registrar el swap") }
  }
}

const moveSchema = z.object({
  fromAssetId: z.string().uuid(),
  quantity: z.number().positive(),
  toAccountId: z.string().uuid(),
  networkFee: z.number().nonnegative().optional().default(0),
  date: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function moveAssetBetweenAccounts(
  input: z.infer<typeof moveSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = moveSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: fromRaw } = await supabase.from("assets").select("*").eq("id", d.fromAssetId).maybeSingle()
    if (!fromRaw) return { success: false, error: "Activo de origen no encontrado" }
    const from = fromRaw as Asset
    const assetPermission = await canDirectlyMutateAsset(profile, from.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(from.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }
    if (from.status === "closed") return { success: false, error: "La posición está cerrada" }
    if (d.toAccountId === from.account_id) return { success: false, error: "Elegí una cartera de destino distinta" }

    const { data: destAccount } = await supabase.from("accounts").select("type, created_by, is_active").eq("id", d.toAccountId).maybeSingle()
    if (!destAccount || destAccount.type !== "investment") {
      return { success: false, error: "La cuenta de destino debe ser una cartera de inversión" }
    }
    if (!memberOwnsOrAdmin(profile, destAccount.created_by as string | null)) {
      return { success: false, error: "No tenés permiso para operar la cartera de destino" }
    }
    if (destAccount.is_active === false) {
      return { success: false, error: "La cartera de destino está cerrada" }
    }

    const totalQty = Number(from.quantity ?? 0)
    if (totalQty <= 0) return { success: false, error: "La posición no tiene cantidad" }
    if (d.quantity > totalQty + 1e-9) return { success: false, error: "No podés mover más de lo que tenés" }
    if (d.networkFee >= d.quantity) {
      return { success: false, error: "La comisión de red no puede ser mayor o igual a la cantidad retirada" }
    }

    // La cantidad que sale de la cartera de origen paga costo/comisión de red; la
    // cartera de destino recibe menos. El costo base se traslada en proporción a
    // lo efectivamente recibido — el costo de la porción consumida por la
    // comisión se pierde silenciosamente, igual que en un swap/mover sin comisión.
    const receivedQuantity = d.quantity - d.networkFee
    const fraction = Math.min(1, d.quantity / totalQty)
    const costMovedArs = Number(from.cost_basis_ars) * fraction
    const costMovedUsd = Number(from.cost_basis_usd) * fraction
    const costArrivedArs = costMovedArs * (receivedQuantity / d.quantity)
    const costArrivedUsd = costMovedUsd * (receivedQuantity / d.quantity)

    const feeNote = d.networkFee > 0 ? `Comisión de red: ${d.networkFee} ${from.ticker ?? ""}`.trim() : null
    const notes = [feeNote, d.notes ?? null].filter(Boolean).join(" · ") || null

    const foundTarget = await findOpenAsset(supabase, d.toAccountId, from.type, from.coin_id, from.ticker)
    const target = foundTarget && memberOwnsOrAdmin(profile, foundTarget.created_by) ? foundTarget : null
    const toPayload = target
      ? {
          id: target.id,
          account_id: d.toAccountId,
          quantity: Number(target.quantity ?? 0) + receivedQuantity,
          cost_basis_ars: Number(target.cost_basis_ars) + costArrivedArs,
          cost_basis_usd: Number(target.cost_basis_usd) + costArrivedUsd,
          updated_by: profile.id,
        }
      : {
          account_id: d.toAccountId,
          type: from.type,
          name: from.name,
          ticker: from.ticker,
          coin_id: from.coin_id,
          quantity: receivedQuantity,
          cost_basis_ars: costArrivedArs,
          cost_basis_usd: costArrivedUsd,
          cedear_ratio: from.cedear_ratio,
          opened_at: d.date,
          created_by: profile.id,
          updated_by: profile.id,
        }

    const { error } = await supabase.rpc("apply_asset_move", {
      p_from: reducedSourcePayload(from, fraction, d.quantity, profile.id, d.date),
      p_to: toPayload,
      p_move: {
        quantity_from: d.quantity,
        quantity_to: receivedQuantity,
        movement_date: d.date,
        notes,
        created_by: profile.id,
      },
    })
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error moving asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al mover el activo") }
  }
}

// ─── Dual Investments (Binance-style structured product) ────────────────────
// Locks a slice of a held crypto position into a fixed-term contract via
// apply_dual_investment_open; at settlement (always a manual entry — no
// automated settlement-price lookup exists), apply_dual_investment_settle
// either credits back the same asset or converts into the counter asset at
// the strike price, optionally re-locking the proceeds into a new cycle
// (auto-compound, same pair only). See docs/16-investments-module-design.md §15.

const createDualInvestmentSchema = z.object({
  accountId: z.string().uuid(),
  sourceAssetId: z.string().uuid(),
  direction: z.enum(["buy_low", "sell_high"]),
  principalQuantity: z.number().positive(),
  strikePrice: z.number().positive(),
  apy: z.number().nonnegative(),
  counterCoinId: z.string().trim().max(80).nullable().optional(),
  counterTicker: z.string().trim().max(30).nullable().optional(),
  counterName: z.string().trim().max(120).nullable().optional(),
  subscribedAt: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  settlementDate: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
})

export async function createDualInvestment(
  input: z.infer<typeof createDualInvestmentSchema>,
): Promise<{ success: boolean; error?: string; data?: { id: string } }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = createDualInvestmentSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    const supabase = await createClient()
    const { data: assetRaw } = await supabase.from("assets").select("*").eq("id", d.sourceAssetId).maybeSingle()
    if (!assetRaw) return { success: false, error: "Activo no encontrado" }
    const a = assetRaw as Asset
    if (a.account_id !== d.accountId) return { success: false, error: "El activo no pertenece a esa cartera" }
    if (a.status === "closed") return { success: false, error: "La posición ya está cerrada" }
    if (a.type !== "crypto") return { success: false, error: "Las inversiones duales solo aplican a criptomonedas" }

    const assetPermission = await canDirectlyMutateAsset(profile, a.created_by)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(d.accountId, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const totalQty = Number(a.quantity ?? 0)
    if (d.principalQuantity > totalQty + 1e-9) {
      return { success: false, error: "No hay suficiente cantidad disponible en el activo" }
    }
    const fraction = totalQty > 0 ? d.principalQuantity / totalQty : 0

    const { data, error } = await supabase.rpc("apply_dual_investment_open", {
      p_source: { id: a.id },
      p_contract: {
        account_id: d.accountId,
        direction: d.direction,
        principal_quantity: d.principalQuantity,
        principal_cost_basis_ars: Number(a.cost_basis_ars) * fraction,
        principal_cost_basis_usd: Number(a.cost_basis_usd) * fraction,
        strike_price: d.strikePrice,
        apy: d.apy,
        counter_coin_id: d.counterCoinId ?? null,
        counter_ticker: d.counterTicker ?? null,
        counter_name: d.counterName ?? null,
        subscribed_at: d.subscribedAt,
        settlement_date: d.settlementDate,
        notes: d.notes ?? null,
      },
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true, data: { id: data as string } }
  } catch (error: unknown) {
    logServerError("Error creating dual investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al crear la inversión dual") }
  }
}

const settleDualInvestmentSchema = z.object({
  dualInvestmentId: z.string().uuid(),
  exercised: z.boolean(),
  settledQuantity: z.number().positive(),
  settledAssetId: z.string().uuid().nullable().optional(), // merge into an existing held asset
  newAsset: z
    .object({
      name: z.string().trim().min(1).max(120),
      ticker: z.string().trim().max(30).nullable().optional(),
      coinId: z.string().trim().max(80).nullable().optional(),
    })
    .nullable()
    .optional(), // create a new asset row — used only when settledAssetId is absent
  settledAt: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
  notes: z.string().trim().max(2000).nullable().optional(),
  // Auto-compound, same pair only: server derives the new cycle's source/direction/counter
  // from the settling contract's own outcome; only these three genuinely-per-cycle terms
  // are user-entered.
  autoCompound: z
    .object({
      strikePrice: z.number().positive(),
      apy: z.number().nonnegative(),
      settlementDate: z.string().refine((v) => normalizeDateOnly(v) === v, "Fecha inválida"),
      notes: z.string().trim().max(2000).nullable().optional(),
    })
    .nullable()
    .optional(),
})

export async function settleDualInvestment(
  input: z.infer<typeof settleDualInvestmentSchema>,
): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    const parsed = settleDualInvestmentSchema.safeParse(input)
    if (!parsed.success) return { success: false, error: parsed.error.issues[0]?.message ?? "Datos inválidos" }
    const d = parsed.data

    if (!d.settledAssetId && !d.newAsset) {
      return { success: false, error: "Indicá en qué activo se acreditó la liquidación" }
    }

    const supabase = await createClient()
    const { data: diRaw } = await supabase.from("dual_investments").select("*").eq("id", d.dualInvestmentId).maybeSingle()
    if (!diRaw) return { success: false, error: "Inversión dual no encontrada" }
    const di = diRaw as DualInvestment
    if (di.status !== "pending") return { success: false, error: "La inversión dual ya fue liquidada o cancelada" }

    const { data: sourceAsset } = await supabase.from("assets").select("created_by").eq("id", di.source_asset_id).maybeSingle()
    const assetPermission = await canDirectlyMutateAsset(profile, (sourceAsset?.created_by as string | null) ?? null)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(di.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const settledAsset = d.settledAssetId
      ? { id: d.settledAssetId, account_id: di.account_id }
      : {
          account_id: di.account_id,
          type: "crypto",
          name: d.newAsset!.name,
          ticker: d.newAsset!.ticker ?? null,
          coin_id: d.newAsset!.coinId ?? null,
        }

    const { error } = await supabase.rpc("apply_dual_investment_settle", {
      p_settlement: {
        id: d.dualInvestmentId,
        exercised: d.exercised,
        settled_asset: settledAsset,
        settled_quantity: d.settledQuantity,
        settled_at: d.settledAt,
        notes: d.notes ?? null,
      },
      p_next: d.autoCompound
        ? {
            strike_price: d.autoCompound.strikePrice,
            apy: d.autoCompound.apy,
            settlement_date: d.autoCompound.settlementDate,
            notes: d.autoCompound.notes ?? null,
          }
        : null,
    })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error settling dual investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al liquidar la inversión dual") }
  }
}

export async function cancelDualInvestment(id: string): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }

    const supabase = await createClient()
    const { data: diRaw } = await supabase.from("dual_investments").select("*").eq("id", id).maybeSingle()
    if (!diRaw) return { success: false, error: "Inversión dual no encontrada" }
    const di = diRaw as DualInvestment
    if (di.status !== "pending") return { success: false, error: "La inversión dual ya fue liquidada o cancelada" }

    const { data: sourceAsset } = await supabase.from("assets").select("created_by").eq("id", di.source_asset_id).maybeSingle()
    const assetPermission = await canDirectlyMutateAsset(profile, (sourceAsset?.created_by as string | null) ?? null)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(di.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const { error } = await supabase.rpc("apply_dual_investment_cancel", { p_cancel: { id } })
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error cancelling dual investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al cancelar la inversión dual") }
  }
}

export async function updateDualInvestment(params: {
  dualInvestmentId: string
  strikePrice?: number
  apy?: number
  settlementDate?: string
  counterCoinId?: string | null
  counterTicker?: string | null
  counterName?: string | null
  notes?: string | null
}): Promise<{ success: boolean; error?: string }> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    if (params.settlementDate !== undefined && normalizeDateOnly(params.settlementDate) !== params.settlementDate) {
      return { success: false, error: "Fecha inválida" }
    }

    const supabase = await createClient()
    const { data: diRaw } = await supabase.from("dual_investments").select("*").eq("id", params.dualInvestmentId).maybeSingle()
    if (!diRaw) return { success: false, error: "Inversión dual no encontrada" }
    const di = diRaw as DualInvestment
    if (di.status !== "pending") return { success: false, error: "Solo se pueden editar inversiones duales pendientes" }

    const { data: sourceAsset } = await supabase.from("assets").select("created_by").eq("id", di.source_asset_id).maybeSingle()
    const assetPermission = await canDirectlyMutateAsset(profile, (sourceAsset?.created_by as string | null) ?? null)
    if (!assetPermission.allowed) return { success: false, error: assetPermission.error }
    const accountPermission = await canMutateInvestmentAccount(di.account_id, profile)
    if (!accountPermission.allowed) return { success: false, error: accountPermission.error }

    const update: Record<string, unknown> = { updated_by: profile.id, updated_at: new Date().toISOString() }
    if (params.strikePrice !== undefined) update.strike_price = params.strikePrice
    if (params.apy !== undefined) update.apy = params.apy
    if (params.settlementDate !== undefined) update.settlement_date = params.settlementDate
    if (params.counterCoinId !== undefined) update.counter_coin_id = params.counterCoinId
    if (params.counterTicker !== undefined) update.counter_ticker = params.counterTicker
    if (params.counterName !== undefined) update.counter_name = params.counterName
    if (params.notes !== undefined) update.notes = params.notes

    const { error } = await supabase.from("dual_investments").update(update).eq("id", params.dualInvestmentId)
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error updating dual investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al actualizar la inversión dual") }
  }
}

/**
 * Solo se pueden eliminar contratos ya liquidados o cancelados — uno pendiente
 * todavía tiene principal real bloqueado, y solo cancelDualInvestment sabe
 * restituirlo de forma atómica.
 */
export async function deleteDualInvestment(id: string): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden eliminar datos" }

    const supabase = await createClient()
    const { data: diRaw, error: diError } = await supabase
      .from("dual_investments")
      .select("status, source_asset_id")
      .eq("id", id)
      .maybeSingle()
    if (diError) return { success: false, error: diError.message }
    if (!diRaw) return { success: false, error: "Inversión dual no encontrada" }
    if (diRaw.status === "pending" || diRaw.status === "settling") {
      return { success: false, error: "Cancelá el contrato antes de eliminarlo" }
    }

    const { data: sourceAsset, error: assetError } = await supabase
      .from("assets")
      .select("created_by")
      .eq("id", diRaw.source_asset_id)
      .maybeSingle()
    if (assetError) return { success: false, error: assetError.message }
    if (!sourceAsset) return { success: false, error: "Activo de origen no encontrado" }

    const authorization = await authorizeInvestmentDeletion(
      profile,
      "asset",
      "dual_investment",
      id,
      (sourceAsset.created_by as string | null) ?? null,
    )
    if (authorization.outcome === "denied") {
      return { success: false, error: authorization.error }
    }
    if (authorization.outcome === "pending") {
      revalidateInvestmentPaths()
      return { success: true, pending: true }
    }

    const { error } = await supabase.rpc("delete_dual_investment", { p_dual_investment_id: id })
    if (error) {
      if (error.code === "23503") {
        return { success: false, error: "Este contrato tiene un ciclo posterior; eliminá ese primero" }
      }
      return { success: false, error: error.message }
    }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting dual investment:", error)
    return { success: false, error: getErrorMessage(error, "Error al eliminar la inversión dual") }
  }
}

export async function deleteInvestmentAccount(id: string): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden eliminar datos" }

    const supabase = await createClient()
    const { data: account, error: accountError } = await supabase
      .from("accounts")
      .select("type, created_by")
      .eq("id", id)
      .maybeSingle()
    if (accountError) return { success: false, error: accountError.message }
    if (!account || account.type !== "investment") {
      return { success: false, error: "Cartera de inversión no encontrada" }
    }

    const authorization = await authorizeInvestmentDeletion(
      profile,
      "account",
      "account",
      id,
      (account.created_by as string | null) ?? null,
    )
    if (authorization.outcome === "denied") {
      return { success: false, error: authorization.error }
    }
    if (authorization.outcome === "pending") {
      revalidateInvestmentPaths()
      return { success: true, pending: true }
    }

    const { error } = await supabase.rpc("delete_investment_account", { p_account_id: id })
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting investment account:", error)
    return { success: false, error: getErrorMessage(error, "Error al eliminar la cartera") }
  }
}

export async function setInvestmentAccountActive(id: string, isActive: boolean): Promise<{
  success: boolean
  error?: string
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }

    const permission = await canMutateInvestmentAccount(id, profile, { allowInactive: true })
    if (!permission.allowed) return { success: false, error: permission.error }

    const supabase = await createClient()
    const { error } = await supabase
      .from("accounts")
      .update({ is_active: isActive, updated_by: profile.id, updated_at: new Date().toISOString() })
      .eq("id", id)
      .eq("type", "investment")
    if (error) return { success: false, error: error.message }

    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error updating investment account status:", error)
    return { success: false, error: getErrorMessage(error, "Error al actualizar la cartera") }
  }
}

export async function deleteAsset(id: string): Promise<{
  success: boolean
  pending?: boolean
  error?: string
}> {
  try {
    const profile = await getCurrentProfile()
    if (!profile) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Los espectadores no pueden eliminar datos" }

    const supabase = await createClient()
    const { data: asset, error: assetError } = await supabase
      .from("assets")
      .select("created_by")
      .eq("id", id)
      .maybeSingle()
    if (assetError) return { success: false, error: assetError.message }
    if (!asset) return { success: false, error: "Activo no encontrado" }

    const authorization = await authorizeInvestmentDeletion(
      profile,
      "asset",
      "asset",
      id,
      (asset.created_by as string | null) ?? null,
    )
    if (authorization.outcome === "denied") {
      return { success: false, error: authorization.error }
    }
    if (authorization.outcome === "pending") {
      revalidateInvestmentPaths()
      return { success: true, pending: true }
    }

    const { error } = await supabase.rpc("delete_investment_asset", { p_asset_id: id })
    if (error) return { success: false, error: error.message }
    revalidateInvestmentPaths()
    return { success: true }
  } catch (error: unknown) {
    logServerError("Error deleting asset:", error)
    return { success: false, error: getErrorMessage(error, "Error al eliminar el activo") }
  }
}
