"use server"

import { createClient } from "@/lib/supabase/server"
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

export async function syncCryptoPricesFromAPI(
  coinIds?: string,
): Promise<{
  success: boolean
  prices?: { coin_id: string; symbol: string; name: string; price_usd: number; price_ars: number }[]
  error?: string
}> {
  try {
    const supabase = await createClient()
    const today = toLocalDateString(new Date())
    const coins = coinIds || "bitcoin,ethereum,solana,ripple,cardano,polkadot,chainlink,avalanche-2"

    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${coins}&vs_currencies=usd,ars&include_24hr_change=true&include_market_cap=true`

    const response = await fetch(url, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    })

    if (!response.ok) {
      return { success: false, error: `CoinGecko API error: ${response.statusText}` }
    }

    const data = (await response.json()) as Record<string, CoinGeckoPrice>

    const pricesToSave = Object.entries(data)
      .filter(([coinId]) => COIN_META[coinId])
      .map(([coinId, prices]) => {
        const meta = COIN_META[coinId]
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
