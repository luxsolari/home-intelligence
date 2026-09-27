"use server"

import { revalidatePath } from "next/cache"
import { getHouseholdTimezone, getSettingsMap, upsertSetting } from "@/features/settings/actions"
import { getDateOnlyInTZ } from "@/lib/date-utils"
import { logServerError } from "@/lib/utils"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"
import type { CryptoPrice, ExchangeRate } from "@/lib/types"

// Exchange rates
type ApiExchangeRate = {
  rate_type: string
  buy_rate: number
  sell_rate: number
  spread?: number
}

type DolarApiRate = {
  casa: string
  nombre: string
  compra: number
  venta: number
  fechaActualizacion: string
}

const DOLAR_CASA_MAP: Record<string, string> = {
  oficial: "usd_oficial",
  cripto: "usd_crypto",
  tarjeta: "usd_tarjeta",
  bolsa: "usd_mep",
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message
    if (typeof message === "string" && message.trim()) return message
  }
  return fallback
}

export async function getLatestExchangeRates(): Promise<{ success: boolean; data: ExchangeRate[]; error?: string }> {
  try {
    const supabase = await createClient()

    // Get the most recent rates for each type
    const { data, error } = await supabase
      .from("exchange_rates")
      .select("*")
      .order("recorded_at", { ascending: false })
      .order("created_at", { ascending: false })

    if (error) {
      logServerError("Error fetching exchange rates:", error)
      return { success: false, data: [], error: error.message }
    }

    if (!data || data.length === 0) {
      return { success: true, data: [] }
    }

    // Only track these canonical rate types
    const validTypes = ["usd_oficial", "usd_crypto", "usd_tarjeta", "usd_mep"]

    // Get only the latest rate for each valid type
    const latestByType = new Map<string, ExchangeRate>()
    data.forEach((rate) => {
      if (validTypes.includes(rate.rate_type) && !latestByType.has(rate.rate_type)) {
        latestByType.set(rate.rate_type, rate as ExchangeRate)
      }
    })

    return { success: true, data: Array.from(latestByType.values()) }
  } catch (error) {
    logServerError("Exception fetching exchange rates:", error)
    return { success: false, data: [], error: "Error inesperado al cargar cotizaciones" }
  }
}

export async function updateExchangeRate(
  rateType: string,
  buyRate: number,
  sellRate?: number,
): Promise<{ success: boolean; error?: string }> {
  try {
    const supabase = await createClient()

    // If sellRate not provided, use buyRate (simple update)
    const actualSellRate = sellRate ?? buyRate
    const spread = actualSellRate - buyRate
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())

    const { error } = await supabase.from("exchange_rates").insert([
      {
        rate_type: rateType,
        buy_rate: buyRate,
        sell_rate: actualSellRate,
        spread: spread,
        source: "manual",
        recorded_at: today,
      },
    ])

    if (error) {
      logServerError("Error updating exchange rate:", error)
      return { success: false, error: error.message }
    }

    revalidatePath("/")
    revalidatePath("/cotizaciones")
    return { success: true }
  } catch (error) {
    logServerError("Exception updating exchange rate:", error)
    return { success: false, error: "Error inesperado al actualizar cotización" }
  }
}

export async function syncExchangeRatesFromAPI(options?: { syncRunId?: string; useAdmin?: boolean }): Promise<{
  success: boolean
  rates?: { rate_type: string; buy_rate: number; sell_rate: number }[]
  error?: string
}> {
  try {
    const supabase = options?.useAdmin ? createAdminClient() : await createClient()
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())

    const response = await fetch("https://dolarapi.com/v1/dolares", { cache: "no-store" })
    if (!response.ok) {
      return { success: false, error: "Error al conectar con la API de cotizaciones" }
    }

    const data = (await response.json()) as DolarApiRate[]
    const ratesToSave: ApiExchangeRate[] = data
      .filter((r) => DOLAR_CASA_MAP[r.casa])
      .map((r) => ({
        rate_type: DOLAR_CASA_MAP[r.casa],
        buy_rate: r.compra,
        sell_rate: r.venta,
        spread: r.venta - r.compra,
      }))

    if (ratesToSave.length === 0) {
      return { success: false, error: "No se encontraron cotizaciones válidas para guardar" }
    }

    // Insert all rates
    const inserts = ratesToSave.map((r) => ({
      rate_type: r.rate_type,
      buy_rate: r.buy_rate,
      sell_rate: r.sell_rate,
      spread: r.spread ?? r.sell_rate - r.buy_rate,
      source: "api",
      recorded_at: today,
      sync_run_id: options?.syncRunId ?? null,
    }))

    const { error } = await supabase.from("exchange_rates").insert(inserts)
    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath("/")
    revalidatePath("/cotizaciones")

    return {
      success: true,
      rates: ratesToSave.map((r) => ({
        rate_type: r.rate_type,
        buy_rate: r.buy_rate,
        sell_rate: r.sell_rate,
      })),
    }
  } catch (error: unknown) {
    logServerError("Error syncing exchange rates:", error)
    return { success: false, error: getErrorMessage(error, "Error inesperado al sincronizar") }
  }
}

export async function getExchangeRateHistory(
  limit = 120,
): Promise<{ success: boolean; data: ExchangeRate[]; error?: string }> {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from("exchange_rates")
      .select("*")
      .order("created_at", { ascending: false })
      .order("recorded_at", { ascending: false })
      .limit(limit)

    if (error) {
      logServerError("Error fetching exchange rate history:", error)
      return { success: false, data: [], error: error.message }
    }

    return { success: true, data: (data || []) as ExchangeRate[] }
  } catch (error) {
    logServerError("Exception fetching history:", error)
    return { success: false, data: [], error: "Error inesperado" }
  }
}

// Tradable market and FCI prices
type MarketPriceRow = {
  asset_class: "stock" | "cedear" | "bond" | "fci"
  symbol: string
  price_ars: number
  pct_change: number | null
  recorded_at: string
  sync_run_id: string | null
}

// data912.com — free, unauthenticated BYMA market data. Live endpoints refresh
// every ~20s upstream; rate limit is 120 req/min, well within our sync cadence.
type Data912Row = { symbol: string; c: number; pct_change?: number }

async function fetchData912(endpoint: string): Promise<Data912Row[]> {
  const res = await fetch(`https://data912.com/live/${endpoint}`, { cache: "no-store" })
  if (!res.ok) throw new Error(`data912 ${endpoint} error ${res.status}`)
  const data = (await res.json()) as unknown
  if (!Array.isArray(data)) throw new Error(`data912 ${endpoint} returned non-array`)
  return data as Data912Row[]
}

/** Tickers actually held (open positions) for a quantity-based asset type, across all households. */
async function getHeldTickers(
  admin: ReturnType<typeof createAdminClient>,
  type: "stock" | "cedear" | "bond",
): Promise<string[]> {
  const { data } = await admin.from("assets").select("ticker").eq("type", type).eq("status", "open").not("ticker", "is", null)
  const set = new Set<string>()
  for (const row of (data ?? []) as { ticker: string | null }[]) {
    const t = row.ticker?.trim().toUpperCase()
    if (t) set.add(t)
  }
  return Array.from(set)
}

/** Fund names actually held for open FCI positions, across all households. */
async function getHeldFciNames(admin: ReturnType<typeof createAdminClient>): Promise<string[]> {
  const { data } = await admin.from("assets").select("name").eq("type", "fci").eq("status", "open")
  const set = new Set<string>()
  for (const row of (data ?? []) as { name: string | null }[]) {
    const n = row.name?.trim().toLowerCase()
    if (n) set.add(n)
  }
  return Array.from(set)
}

const STOCK_LIKE_ENDPOINTS: Record<"stock" | "cedear" | "bond", string> = {
  stock: "arg_stocks",
  cedear: "arg_cedears",
  bond: "arg_bonds",
}

/** Sync prices only for held market tickers. */
export async function syncMarketPricesFromAPI(
  options?: { syncRunId?: string; useAdmin?: boolean },
): Promise<{ success: boolean; prices?: { asset_class: string; symbol: string; price_ars: number }[]; error?: string }> {
  try {
    const supabase = options?.useAdmin ? createAdminClient() : await createClient()
    const admin = createAdminClient()
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())

    const rowsToInsert: MarketPriceRow[] = []
    const errors: string[] = []

    await Promise.all(
      (Object.entries(STOCK_LIKE_ENDPOINTS) as ["stock" | "cedear" | "bond", string][]).map(async ([assetClass, endpoint]) => {
        try {
          const held = await getHeldTickers(admin, assetClass)
          if (held.length === 0) return
          const heldSet = new Set(held)
          const rows = await fetchData912(endpoint)
          for (const row of rows) {
            const sym = row.symbol?.trim().toUpperCase()
            if (!sym || !heldSet.has(sym)) continue
            if (typeof row.c !== "number" || row.c <= 0) continue
            rowsToInsert.push({
              asset_class: assetClass,
              symbol: sym,
              price_ars: row.c,
              pct_change: typeof row.pct_change === "number" ? row.pct_change : null,
              recorded_at: today,
              sync_run_id: options?.syncRunId ?? null,
            })
          }
        } catch (err) {
          errors.push(`${assetClass}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }),
    )

    if (rowsToInsert.length === 0) {
      if (errors.length === Object.keys(STOCK_LIKE_ENDPOINTS).length) {
        return { success: false, error: errors.join("; ") }
      }
      return { success: true, prices: [] }
    }

    const { error } = await supabase.from("market_prices").insert(rowsToInsert)
    if (error) return { success: false, error: error.message }

    revalidatePath("/activos")

    return {
      success: true,
      prices: rowsToInsert.map(({ asset_class, symbol, price_ars }) => ({ asset_class, symbol, price_ars })),
    }
  } catch (error: unknown) {
    logServerError("Error syncing market prices:", error)
    return { success: false, error: getErrorMessage(error, "Error inesperado al sincronizar precios de mercado") }
  }
}

const FCI_CATEGORIES = ["mercadoDinero", "rentaVariable", "rentaFija", "rentaMixta"] as const

/**
 * Syncs live quota values (vcp) for held FCI (mutual fund) positions from
 * argentinadatos.com, matched by fund name since FCIs don't have tickers.
 */
export async function syncFciPricesFromAPI(
  options?: { syncRunId?: string; useAdmin?: boolean },
): Promise<{ success: boolean; prices?: { symbol: string; price_ars: number }[]; error?: string }> {
  try {
    const supabase = options?.useAdmin ? createAdminClient() : await createClient()
    const admin = createAdminClient()
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())

    const heldNames = await getHeldFciNames(admin)
    if (heldNames.length === 0) return { success: true, prices: [] }
    const heldSet = new Set(heldNames)

    const rowsToInsert: MarketPriceRow[] = []
    const errors: string[] = []

    await Promise.all(
      FCI_CATEGORIES.map(async (category) => {
        try {
          const res = await fetch(`https://api.argentinadatos.com/v1/finanzas/fci/${category}/ultimo`, { cache: "no-store" })
          if (!res.ok) throw new Error(`argentinadatos ${category} error ${res.status}`)
          const data = (await res.json()) as unknown
          if (!Array.isArray(data)) throw new Error(`argentinadatos ${category} returned non-array`)
          for (const row of data as { fondo?: string; vcp?: number }[]) {
            const name = row.fondo?.trim().toLowerCase()
            if (!name || !heldSet.has(name)) continue
            if (typeof row.vcp !== "number" || row.vcp <= 0) continue
            rowsToInsert.push({
              asset_class: "fci",
              symbol: row.fondo!.trim(),
              price_ars: row.vcp,
              pct_change: null,
              recorded_at: today,
              sync_run_id: options?.syncRunId ?? null,
            })
          }
        } catch (err) {
          errors.push(`${category}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }),
    )

    if (rowsToInsert.length === 0) {
      if (errors.length === FCI_CATEGORIES.length) return { success: false, error: errors.join("; ") }
      return { success: true, prices: [] }
    }

    const { error } = await supabase.from("market_prices").insert(rowsToInsert)
    if (error) return { success: false, error: error.message }

    revalidatePath("/activos")

    return { success: true, prices: rowsToInsert.map(({ symbol, price_ars }) => ({ symbol, price_ars })) }
  } catch (error: unknown) {
    logServerError("Error syncing FCI prices:", error)
    return { success: false, error: getErrorMessage(error, "Error inesperado al sincronizar precios de FCI") }
  }
}

interface CoinGeckoPrice {
  usd: number
  ars: number
  usd_market_cap: number
  usd_24h_change: number
  ars_24h_change: number
}

const COIN_META: Record<string, { symbol: string; name: string }> = {
  bitcoin: { symbol: "BTC", name: "Bitcoin" },
  ethereum: { symbol: "ETH", name: "Ethereum" },
  tether: { symbol: "USDT", name: "Tether" },
  "usd-coin": { symbol: "USDC", name: "USD Coin" },
  binancecoin: { symbol: "BNB", name: "BNB" },
  solana: { symbol: "SOL", name: "Solana" },
  ripple: { symbol: "XRP", name: "Ripple" },
  dogecoin: { symbol: "DOGE", name: "Dogecoin" },
  cardano: { symbol: "ADA", name: "Cardano" },
  polkadot: { symbol: "DOT", name: "Polkadot" },
  chainlink: { symbol: "LINK", name: "Chainlink" },
  "avalanche-2": { symbol: "AVAX", name: "Avalanche" },
  "matic-network": { symbol: "MATIC", name: "Polygon" },
  "the-open-network": { symbol: "TON", name: "TON" },
  "shiba-inu": { symbol: "SHIB", name: "Shiba Inu" },
  "wrapped-bitcoin": { symbol: "WBTC", name: "Wrapped Bitcoin" },
  "dai": { symbol: "DAI", name: "Dai" },
  "litecoin": { symbol: "LTC", name: "Litecoin" },
  "uniswap": { symbol: "UNI", name: "Uniswap" },
  "cosmos": { symbol: "ATOM", name: "Cosmos" },
  "near": { symbol: "NEAR", name: "NEAR Protocol" },
  "aptos": { symbol: "APT", name: "Aptos" },
  "arbitrum": { symbol: "ARB", name: "Arbitrum" },
  "optimism": { symbol: "OP", name: "Optimism" },
  "sui": { symbol: "SUI", name: "Sui" },
  "pepe": { symbol: "PEPE", name: "Pepe" },
}

function toFallbackSymbol(coinId: string) {
  return coinId
    .split("-")
    .filter(Boolean)
    .map((part) => part.slice(0, 3))
    .join("")
    .toUpperCase()
    .slice(0, 8)
}

function toFallbackName(coinId: string) {
  return coinId
    .split("-")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ")
}

export async function syncCryptoPricesFromAPI(
  coinIds?: string,
  options?: { syncRunId?: string; useAdmin?: boolean; coinMetaOverrides?: Record<string, { symbol: string; name: string }> },
): Promise<{
  success: boolean
  prices?: { coin_id: string; symbol: string; name: string; price_usd: number; price_ars: number }[]
  error?: string
}> {
  try {
    const supabase = options?.useAdmin ? createAdminClient() : await createClient()
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())
    const defaultCoins = "bitcoin,ethereum,solana,ripple,cardano,polkadot,chainlink,avalanche-2"
    const coins = coinIds || defaultCoins

    const fetchPrices = async (coinList: string) => {
      const url = `https://api.coingecko.com/api/v3/simple/price?ids=${coinList}&vs_currencies=usd,ars&include_24hr_change=true&include_market_cap=true`
      return fetch(url, {
        next: { revalidate: 120 },
        headers: { Accept: "application/json" },
      })
    }

    let response = await fetchPrices(coins)

    // If rate-limited, retry once with a reduced subset to maximize save chances.
    if (response.status === 429) {
      const reduced = coins.split(",").slice(0, 4).join(",")
      if (reduced && reduced !== coins) {
        response = await fetchPrices(reduced)
      }
    }

    if (!response.ok) {
      const errBody = await response.text().catch(() => "")
      return {
        success: false,
        error: `CoinGecko API error ${response.status}: ${response.statusText}${errBody ? ` - ${errBody.slice(0, 120)}` : ""}`,
      }
    }

    const data = (await response.json()) as Record<string, CoinGeckoPrice>

    const resolvedMeta = { ...COIN_META, ...(options?.coinMetaOverrides ?? {}) }

    // Skip coins with no valid USD price; guard all fields against undefined
    // (CoinGecko may omit ars/market_cap/change for some coins — price_ars is NOT NULL in schema)
    const pricesToSave = Object.entries(data)
      .filter(([, prices]) => prices.usd != null && prices.usd > 0)
      .map(([coinId, prices]) => {
        const meta = resolvedMeta[coinId] || {
          symbol: toFallbackSymbol(coinId),
          name: toFallbackName(coinId),
        }
        return {
          coin_id: coinId,
          symbol: meta.symbol,
          name: meta.name,
          price_usd: prices.usd,
          price_ars: prices.ars ?? 0,
          market_cap_usd: prices.usd_market_cap ?? null,
          change_24h_usd: prices.usd_24h_change ?? null,
          change_24h_ars: prices.ars_24h_change ?? null,
          recorded_at: today,
          sync_run_id: options?.syncRunId ?? null,
        }
      })

    if (pricesToSave.length === 0) {
      return { success: false, error: "No valid crypto prices found" }
    }

    const { error } = await supabase.from("crypto_prices").insert(pricesToSave)

    if (error) {
      logServerError("Error saving crypto prices:", error)
      return { success: false, error: error.message }
    }

    revalidatePath("/")
    revalidatePath("/cotizaciones")

    return {
      success: true,
      prices: pricesToSave.map((p) => ({
        coin_id: p.coin_id,
        symbol: p.symbol,
        name: p.name,
        price_usd: p.price_usd,
        price_ars: p.price_ars,
      })),
    }
  } catch (error: unknown) {
    logServerError("Error syncing crypto prices:", error)
    return {
      success: false,
      error: error instanceof Error ? error.message : "Unknown error syncing crypto prices",
    }
  }
}

export async function getTrackedCryptoOptions(): Promise<{
  success: boolean
  data: CryptoPrice[]
  error?: string
}> {
  try {
    const supabase = await createClient()

    // Use getSettingsMap() so user_settings overrides are applied correctly
    const settingsMap = await getSettingsMap()

    const defaultCoins = "bitcoin,ethereum,solana,ripple,cardano,polkadot,chainlink,avalanche-2"
    const trackedIds = (settingsMap.tracked_cryptos || defaultCoins)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)

    // Parse custom_cryptos for symbol/name overrides from the user's own metadata
    const customMeta: Record<string, { symbol: string; name: string }> = {}
    try {
      const parsed = JSON.parse(settingsMap.custom_cryptos || "[]")
      if (Array.isArray(parsed)) {
        for (const coin of parsed) {
          if (coin?.id && coin?.symbol) {
            customMeta[String(coin.id)] = {
              symbol: String(coin.symbol).toUpperCase(),
              name: String(coin.name || coin.id),
            }
          }
        }
      }
    } catch { /* ignore malformed JSON */ }

    const resolvedMeta = { ...COIN_META, ...customMeta }

    // Load latest prices from DB for value computation
    const { data: priceRows } = await supabase
      .from("crypto_prices")
      .select("*")
      .order("symbol", { ascending: true })
      .order("created_at", { ascending: false })

    const priceByCoinId = new Map<string, CryptoPrice>()
    const priceBySymbol = new Map<string, CryptoPrice>()
    for (const row of (priceRows ?? []) as CryptoPrice[]) {
      if (row.coin_id && !priceByCoinId.has(row.coin_id)) priceByCoinId.set(row.coin_id, row)
      const sym = row.symbol.toUpperCase()
      if (!priceBySymbol.has(sym)) priceBySymbol.set(sym, row)
    }

    const result: CryptoPrice[] = []
    const seenSymbols = new Set<string>()
    const now = new Date().toISOString()

    for (const coinId of trackedIds) {
      const meta = resolvedMeta[coinId] || {
        symbol: toFallbackSymbol(coinId),
        name: toFallbackName(coinId),
      }
      const symbol = meta.symbol.toUpperCase()
      if (seenSymbols.has(symbol)) continue
      seenSymbols.add(symbol)

      const existing = priceByCoinId.get(coinId) || priceBySymbol.get(symbol)
      if (existing) {
        // Always use the canonical symbol/name from settings metadata
        result.push({ ...existing, symbol, name: meta.name })
      } else {
        // Coin is tracked but not yet synced — include it with zero prices
        // so it appears in the dropdown; auto-price won't activate (price_usd = 0)
        result.push({
          id: `placeholder-${coinId}`,
          coin_id: coinId,
          symbol,
          name: meta.name,
          price_usd: 0,
          price_ars: 0,
          market_cap_usd: null,
          change_24h_usd: null,
          change_24h_ars: null,
          recorded_at: now.split("T")[0],
          sync_run_id: null,
          created_at: now,
          updated_at: now,
        } as CryptoPrice)
      }
    }

    return {
      success: true,
      data: result.sort((a, b) => a.symbol.localeCompare(b.symbol)),
    }
  } catch (error: unknown) {
    logServerError("Exception fetching tracked crypto options:", error)
    return { success: false, data: [], error: "Error inesperado al cargar tickers de criptos" }
  }
}

export async function getLatestCryptoPrices(): Promise<{
  success: boolean
  data: CryptoPrice[]
  error?: string
}> {
  try {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from("crypto_prices")
      .select("*")
      .order("symbol", { ascending: true })
      .order("created_at", { ascending: false })

    if (error) {
      logServerError("Error fetching latest crypto prices:", error)
      return { success: false, data: [], error: error.message }
    }

    // Keep only the most recent row per symbol
    const seen = new Set<string>()
    const latest: CryptoPrice[] = []
    for (const row of (data ?? []) as CryptoPrice[]) {
      if (!seen.has(row.symbol)) {
        seen.add(row.symbol)
        latest.push(row)
      }
    }

    return { success: true, data: latest }
  } catch (error: unknown) {
    logServerError("Exception fetching latest crypto prices:", error)
    return { success: false, data: [], error: "Error inesperado al cargar precios" }
  }
}

export async function getCryptoPriceHistory(
  limit = 120,
): Promise<{ success: boolean; data: CryptoPrice[]; error?: string }> {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase
      .from("crypto_prices")
      .select("*")
      .order("created_at", { ascending: false })
      .order("coin_id", { ascending: true })
      .limit(limit)

    if (error) {
      logServerError("Error fetching crypto price history:", error)
      return { success: false, data: [], error: error.message }
    }

    return { success: true, data: (data || []) as CryptoPrice[] }
  } catch (error: unknown) {
    logServerError("Exception fetching crypto price history:", error)
    return { success: false, data: [], error: "Error inesperado al cargar historial de criptos" }
  }
}

export async function addCryptoToTracked(
  coinId: string,
  symbol: string,
  name: string,
): Promise<{ success: boolean; error?: string }> {
  try {
    const settingsMap = await getSettingsMap()
    const defaultCoins = "bitcoin,ethereum,solana,ripple,cardano,polkadot,chainlink,avalanche-2"
    const current = (settingsMap.tracked_cryptos || defaultCoins)
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)

    if (current.includes(coinId)) return { success: true }

    const newTracked = [...current, coinId].join(",")

    let customCryptos: Array<{ id: string; symbol: string; name: string }> = []
    try {
      customCryptos = JSON.parse(settingsMap.custom_cryptos || "[]")
    } catch { /* ignore */ }

    const isBuiltIn = !!COIN_META[coinId]
    if (!isBuiltIn && !customCryptos.some((c) => c.id === coinId)) {
      customCryptos = [...customCryptos, { id: coinId, symbol: symbol.toUpperCase(), name }]
    }

    const [r1, r2] = await Promise.all([
      upsertSetting("tracked_cryptos", newTracked),
      upsertSetting("custom_cryptos", JSON.stringify(customCryptos)),
    ])
    if (!r1.success) return { success: false, error: r1.error }
    if (!r2.success) return { success: false, error: r2.error }

    revalidatePath("/cotizaciones")

    return { success: true }
  } catch (error: unknown) {
    logServerError("Error adding crypto to tracked:", error)
    return { success: false, error: "Error al agregar la cripto al seguimiento" }
  }
}
