"use server"

import { revalidatePath } from "next/cache"
import { getHouseholdTimezone, getSettingsMap, upsertSetting } from "@/features/settings/actions"
import { getDateOnlyInTZ } from "@/lib/date-utils"
import { logServerError } from "@/lib/utils"
import { createClient } from "@/lib/supabase/server"
import type { CryptoPrice, ExchangeRate } from "@/lib/types"
import { COIN_META, toFallbackName, toFallbackSymbol } from "./crypto"
import { getCurrentProfile } from "@/features/people/profiles"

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
