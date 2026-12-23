"use server"

import { revalidatePath } from "next/cache"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { getDateOnlyInTZ } from "@/lib/date-utils"
import { logServerError } from "@/lib/utils"
import { createClient } from "@/lib/supabase/server"
import type { CryptoPrice, ExchangeRate } from "@/lib/types"
import { COIN_META, DEFAULT_TRACKED_CRYPTOS, toFallbackName, toFallbackSymbol } from "./crypto"
import { getCurrentProfile } from "@/features/people/profiles"

async function readCryptoTrackingSettings(userId: string): Promise<Record<string, string>> {
  const supabase = await createClient()
  const keys = ["tracked_cryptos", "custom_cryptos"]
  const [global, personal] = await Promise.all([
    supabase.from("settings").select("key, value").in("key", keys),
    supabase.from("user_settings").select("key, value").eq("user_id", userId).in("key", keys),
  ])
  if (global.error) throw global.error
  if (personal.error) throw personal.error
  const result: Record<string, string> = {}
  for (const row of [...(global.data ?? []), ...(personal.data ?? [])]) {
    if (row.value != null) result[row.key] = row.value
    else delete result[row.key]
  }
  return result
}

/** A failed read must not turn a saved personal watchlist into defaults. */
export async function getCryptoTrackingSettings(): Promise<Record<string, string>> {
  const profile = await getCurrentProfile()
  if (!profile || profile.deleted_at) throw new Error("No autenticado")
  return readCryptoTrackingSettings(profile.id)
}

export async function getLatestExchangeRates(): Promise<{ success: boolean; data: ExchangeRate[]; error?: string }> {
  try {
    const supabase = await createClient()

    const { data, error } = await supabase.rpc("latest_exchange_rates")

    if (error) {
      logServerError("Error fetching exchange rates:", error)
      return { success: false, data: [], error: error.message }
    }

    return { success: true, data: (data ?? []) as ExchangeRate[] }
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
    const profile = await getCurrentProfile()
    if (!profile || profile.deleted_at) return { success: false, error: "No autenticado" }
    if (profile.role !== "admin") return { success: false, error: "Solo los administradores pueden guardar cotizaciones" }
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

export async function getTrackedCryptoOptions(): Promise<{
  success: boolean
  data: CryptoPrice[]
  snapshot?: { tracked_cryptos: string | null; custom_cryptos: string | null }
  error?: string
}> {
  try {
    const supabase = await createClient()

    const settingsMap = await getCryptoTrackingSettings()

    const trackedIds = (settingsMap.tracked_cryptos ?? DEFAULT_TRACKED_CRYPTOS)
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

    // Load latest prices from DB for value computation.
    const { data: priceRows, error: priceError } = await supabase.rpc("latest_crypto_prices")
    if (priceError) {
      logServerError("Error fetching latest crypto prices:", priceError)
      return { success: false, data: [], error: "Error inesperado al cargar precios" }
    }

    const priceByCoinId = new Map<string, CryptoPrice>()
    for (const row of (priceRows ?? []) as CryptoPrice[]) {
      if (row.coin_id && !priceByCoinId.has(row.coin_id)) priceByCoinId.set(row.coin_id, row)
    }

    const result: CryptoPrice[] = []
    const seenCoins = new Set<string>()
    const now = new Date().toISOString()

    for (const coinId of trackedIds) {
      const meta = resolvedMeta[coinId] || {
        symbol: toFallbackSymbol(coinId),
        name: toFallbackName(coinId),
      }
      const symbol = meta.symbol.toUpperCase()
      if (seenCoins.has(coinId)) continue
      seenCoins.add(coinId)

      const existing = priceByCoinId.get(coinId)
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
      snapshot: { tracked_cryptos: settingsMap.tracked_cryptos ?? null, custom_cryptos: settingsMap.custom_cryptos ?? null },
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
    const { data, error } = await supabase.rpc("latest_crypto_prices")

    if (error) {
      logServerError("Error fetching latest crypto prices:", error)
      return { success: false, data: [], error: error.message }
    }

    // Keep only the most recent row per symbol.
    const rows = [...((data ?? []) as CryptoPrice[])].sort((a, b) => {
      if (a.symbol !== b.symbol) return a.symbol.localeCompare(b.symbol)
      return new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    })
    const seen = new Set<string>()
    const latest: CryptoPrice[] = []
    for (const row of rows) {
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

export async function getDashboardMarketHistory(): Promise<{
  success: boolean
  data: {
    exchangeRates: ExchangeRate[]
    cryptoPrices: CryptoPrice[]
    cryptoSparklines: Record<string, { usd: number[]; ars: number[] }>
    cryptoLatestTimestamp: string | null
    providerExchangeSparklines: Record<string, number[]>
    providerCryptoSparklines: Record<string, number[]>
  }
  error?: string
}> {
  const empty = {
    exchangeRates: [] as ExchangeRate[],
    cryptoPrices: [] as CryptoPrice[],
    cryptoSparklines: {} as Record<string, { usd: number[]; ars: number[] }>,
    cryptoLatestTimestamp: null as string | null,
    providerExchangeSparklines: {} as Record<string, number[]>,
    providerCryptoSparklines: {} as Record<string, number[]>,
  }
  const parseSeriesMap = (value: unknown): Record<string, number[]> => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return {}
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).flatMap(([key, raw]) => {
        if (!Array.isArray(raw)) return []
        const values = raw.map(Number).filter((n) => Number.isFinite(n))
        return [[key, values]]
      }),
    )
  }
  try {
    const supabase = await createClient()
    const [historyResult, providerResult] = await Promise.all([
      supabase.rpc("dashboard_market_history"),
      supabase.rpc("provider_market_sparklines"),
    ])
    if (historyResult.error) {
      logServerError("Error fetching dashboard market history:", historyResult.error)
      return { success: false, data: empty, error: historyResult.error.message }
    }
    if (providerResult.error) {
      logServerError("Error fetching provider market sparklines:", providerResult.error)
    }
    const payload = historyResult.data as {
      exchange_rates?: ExchangeRate[]
      crypto?: { latest_timestamp?: string | null; prices?: CryptoPrice[]; sparklines?: Record<string, { usd: number[]; ars: number[] }> }
    } | null
    if (!payload || !Array.isArray(payload.exchange_rates) || !payload.crypto) {
      return { success: false, data: empty, error: "Historial de mercado inválido" }
    }
    const providerPayload = providerResult.data as { exchange?: unknown; crypto?: unknown } | null
    return {
      success: true,
      data: {
        exchangeRates: payload.exchange_rates,
        cryptoPrices: Array.isArray(payload.crypto.prices) ? payload.crypto.prices : [],
        cryptoSparklines: payload.crypto.sparklines ?? {},
        cryptoLatestTimestamp: payload.crypto.latest_timestamp ?? null,
        providerExchangeSparklines: parseSeriesMap(providerPayload?.exchange),
        providerCryptoSparklines: parseSeriesMap(providerPayload?.crypto),
      },
    }
  } catch (error: unknown) {
    logServerError("Exception fetching dashboard market history:", error)
    return { success: false, data: empty, error: "Error inesperado al cargar historial de mercado" }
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
    const profile = await getCurrentProfile()
    if (!profile || profile.deleted_at) return { success: false, error: "No autenticado" }
    if (profile.role === "viewer") return { success: false, error: "Sin permisos" }
    coinId = coinId.trim()
    symbol = symbol.trim().toUpperCase()
    name = name.trim()
    if (!/^[a-z0-9][a-z0-9-]{0,79}$/.test(coinId) || !symbol || symbol.length > 30 || !name || name.length > 120) {
      return { success: false, error: "Datos de cripto inválidos" }
    }
    const supabase = await createClient()
    const canonical = COIN_META[coinId]
    const { error } = await supabase.rpc("add_tracked_crypto", { p_coin_id: coinId, p_symbol: canonical?.symbol ?? symbol, p_name: canonical?.name ?? name })
    if (error) return { success: false, error: error.message }

    revalidatePath("/cotizaciones")
    revalidatePath("/activos")
    revalidatePath("/transacciones")

    return { success: true }
  } catch (error: unknown) {
    logServerError("Error adding crypto to tracked:", error)
    return { success: false, error: "Error al agregar la cripto al seguimiento" }
  }
}
