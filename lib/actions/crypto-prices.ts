"use server"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import type { CryptoPrice } from "@/lib/types"
import { logServerError } from "@/lib/server-error-utils"
import { toLocalDateString } from "@/lib/utils"
import { getSettingsMap, upsertSetting } from "@/lib/actions/settings"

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
    const today = toLocalDateString(new Date())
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
    revalidatePath("/activos")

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
    revalidatePath("/activos")

    return { success: true }
  } catch (error: unknown) {
    logServerError("Error adding crypto to tracked:", error)
    return { success: false, error: "Error al agregar la cripto al seguimiento" }
  }
}
