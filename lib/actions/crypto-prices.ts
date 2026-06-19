"use server"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import type { CryptoPrice } from "@/lib/types"
import { logServerError } from "@/lib/server-error-utils"
import { toLocalDateString } from "@/lib/utils"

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
  solana: { symbol: "SOL", name: "Solana" },
  ripple: { symbol: "XRP", name: "Ripple" },
  cardano: { symbol: "ADA", name: "Cardano" },
  polkadot: { symbol: "DOT", name: "Polkadot" },
  chainlink: { symbol: "LINK", name: "Chainlink" },
  "avalanche-2": { symbol: "AVAX", name: "Avalanche" },
  "matic-network": { symbol: "MATIC", name: "Polygon" },
  "the-open-network": { symbol: "TON", name: "TON" },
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
  options?: { syncRunId?: string; useAdmin?: boolean },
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

    const pricesToSave = Object.entries(data)
      .map(([coinId, prices]) => {
        const meta = COIN_META[coinId] || {
          symbol: toFallbackSymbol(coinId),
          name: toFallbackName(coinId),
        }
        return {
          coin_id: coinId,
          symbol: meta.symbol,
          name: meta.name,
          price_usd: prices.usd,
          price_ars: prices.ars,
          market_cap_usd: prices.usd_market_cap,
          change_24h_usd: prices.usd_24h_change,
          change_24h_ars: prices.ars_24h_change,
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
