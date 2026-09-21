import { NextResponse } from "next/server"
import { logClientError } from "@/lib/server-error-utils"
import { createClient } from "@/lib/supabase/server"

export const dynamic = "force-dynamic"

function getErrorMessage(error: unknown) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message
    if (typeof message === "string") return message
  }
  return "Error desconocido"
}

// Top cryptos to track by default
const DEFAULT_COINS = "bitcoin,ethereum,solana,ripple,cardano,polkadot,chainlink,avalanche-2"

interface CoinGeckoResponse {
  [coinId: string]: {
    usd: number
    usd_market_cap: number
    usd_24h_change: number
    ars: number
    ars_market_cap: number
    ars_24h_change: number
  }
}

interface CoinMarketChartResponse {
  prices: Array<[number, number]>
}

type CustomCryptoMeta = {
  id: string
  symbol: string
  name: string
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function fetchWithRetry(url: string, init?: RequestInit, retries = 3, baseDelayMs = 250) {
  let lastResponse: Response | null = null
  for (let attempt = 0; attempt <= retries; attempt++) {
    const response = await fetch(url, init)
    lastResponse = response
    if (response.ok) return response

    const retriable = response.status === 429 || response.status >= 500
    if (!retriable || attempt === retries) break

    await sleep(baseDelayMs * 2 ** attempt)
  }

  return lastResponse
}

const COIN_META: Record<string, { symbol: string; name: string; color: string }> = {
  bitcoin: { symbol: "BTC", name: "Bitcoin", color: "#F7931A" },
  ethereum: { symbol: "ETH", name: "Ethereum", color: "#627EEA" },
  solana: { symbol: "SOL", name: "Solana", color: "#9945FF" },
  ripple: { symbol: "XRP", name: "Ripple", color: "#23292F" },
  cardano: { symbol: "ADA", name: "Cardano", color: "#0033AD" },
  polkadot: { symbol: "DOT", name: "Polkadot", color: "#E6007A" },
  chainlink: { symbol: "LINK", name: "Chainlink", color: "#2A5ADA" },
  "avalanche-2": { symbol: "AVAX", name: "Avalanche", color: "#E84142" },
  "matic-network": { symbol: "MATIC", name: "Polygon", color: "#8247E5" },
  "the-open-network": { symbol: "TON", name: "TON", color: "#0098EA" },
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const queryCoins = searchParams.get("coins")
    let coins = queryCoins || DEFAULT_COINS

    // The cookie-aware client, not the service-role one: this only reads the
    // household-global `custom_cryptos` setting, and settings_select_all already
    // grants that to any authenticated caller. Escalating here put a
    // service-role client on a GET route that a read-only account reaches, which
    // is more privilege than the job needs and is what forced the public demo to
    // carry a secret key. An unauthenticated caller simply reads nothing and
    // falls through to the default metadata below.
    const supabase = await createClient()
    const { data: customMetaSetting } = await supabase
      .from("settings")
      .select("value")
      .eq("key", "custom_cryptos")
      .maybeSingle()

    let customMetaById: Record<string, { symbol: string; name: string }> = {}
    try {
      const parsed = JSON.parse(customMetaSetting?.value || "[]") as CustomCryptoMeta[]
      customMetaById = Object.fromEntries(
        (Array.isArray(parsed) ? parsed : [])
          .filter((item) => item?.id)
          .map((item) => [item.id, { symbol: String(item.symbol || "").toUpperCase(), name: String(item.name || "") }]),
      )
    } catch {
      customMetaById = {}
    }

    if (!queryCoins) {
      const { data } = await supabase.from("settings").select("value").eq("key", "tracked_cryptos").maybeSingle()
      const tracked = data?.value?.trim()
      if (tracked) coins = tracked
    }

    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${coins}&vs_currencies=usd,ars&include_24hr_change=true&include_market_cap=true`

    const response = await fetchWithRetry(
      url,
      {
        next: { revalidate: 120 }, // cache 2 minutes
        headers: {
          Accept: "application/json",
        },
      },
      3,
      250,
    )

    const readLastKnownFromDb = async () => {
      const coinIds = coins.split(",").map((coin) => coin.trim()).filter(Boolean)
      const { data: rows } = await supabase
        .from("crypto_prices")
        .select("*")
        .in("coin_id", coinIds)
        .order("created_at", { ascending: false })
        .limit(Math.max(coinIds.length * 50, 200))

      if (!rows || rows.length === 0) return []

      const latestByCoin = new Map<string, (typeof rows)[number]>()
      const historyByCoin = new Map<string, Array<(typeof rows)[number]>>()

      for (const row of rows) {
        if (!latestByCoin.has(row.coin_id)) latestByCoin.set(row.coin_id, row)
        const list = historyByCoin.get(row.coin_id) || []
        list.push(row)
        historyByCoin.set(row.coin_id, list)
      }

      const prices = Array.from(latestByCoin.values()).map((row) => {
        const customMeta = customMetaById[row.coin_id]
        const fallbackMeta = {
          symbol: row.coin_id
            .split("-")
            .filter(Boolean)
            .map((part: string) => part.slice(0, 3))
            .join("")
            .toUpperCase()
            .slice(0, 8),
          name: row.coin_id
            .split("-")
            .filter(Boolean)
            .map((part: string) => part.charAt(0).toUpperCase() + part.slice(1))
            .join(" "),
        }
        const meta = {
          ...(COIN_META[row.coin_id] || { color: "#888888" }),
          ...(customMeta || {}),
          ...(!COIN_META[row.coin_id] && !customMeta ? fallbackMeta : {}),
        }

        const history = (historyByCoin.get(row.coin_id) || []).slice().reverse().slice(-30)
        return {
          id: row.coin_id,
          symbol: meta.symbol,
          name: meta.name,
          color: meta.color,
          price_usd: row.price_usd,
          price_ars: row.price_ars,
          market_cap_usd: row.market_cap_usd,
          change_24h_usd: row.change_24h_usd,
          change_24h_ars: row.change_24h_ars,
          sparkline_usd: history.map((point) => point.price_usd),
          sparkline_ars: history.map((point) => point.price_ars),
        }
      })

      prices.sort((a, b) => (b.market_cap_usd || 0) - (a.market_cap_usd || 0))
      return prices
    }

    if (!response || !response.ok) {
      const fallbackData = await readLastKnownFromDb()
      if (fallbackData.length > 0) {
        return NextResponse.json({
          success: true,
          data: fallbackData,
          source: "last-known-db",
          stale: true,
          warning: "Mostrando ultimo dato guardado: CoinGecko no respondio tras varios reintentos.",
          fetched_at: new Date().toISOString(),
        })
      }

      if (response?.status === 429) {
        return NextResponse.json(
          { success: false, error: "Limite de requests alcanzado en CoinGecko. Intenta en unos minutos." },
          { status: 429 },
        )
      }

      return NextResponse.json(
        { success: false, error: `Error de CoinGecko (${response?.status || "sin respuesta"})` },
        { status: 502 },
      )
    }

    const data: CoinGeckoResponse = await response.json()

    const sparklineEntries = await Promise.all(
      Object.keys(data).map(async (coinId) => {
        try {
          const chartRes = await fetchWithRetry(
            `https://api.coingecko.com/api/v3/coins/${coinId}/market_chart?vs_currency=usd&days=30&interval=daily`,
            { next: { revalidate: 120 }, headers: { Accept: "application/json" } },
            2,
            200,
          )
          if (!chartRes || !chartRes.ok) return [coinId, []] as const
          const chart = (await chartRes.json()) as CoinMarketChartResponse
          const values = (chart.prices || []).map((point) => point[1]).slice(-30)
          return [coinId, values] as const
        } catch {
          return [coinId, []] as const
        }
      }),
    )

    const sparklineMap = Object.fromEntries(sparklineEntries)

    const prices = Object.entries(data).map(([coinId, values]) => {
      const customMeta = customMetaById[coinId]
      const fallbackMeta = {
        symbol: coinId
          .split("-")
          .filter(Boolean)
          .map((part) => part.slice(0, 3))
          .join("")
          .toUpperCase()
          .slice(0, 8),
        name: coinId
          .split("-")
          .filter(Boolean)
          .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
          .join(" "),
      }
      const meta = {
        ...(COIN_META[coinId] || { color: "#888888" }),
        ...(customMeta || {}),
        ...(!COIN_META[coinId] && !customMeta ? fallbackMeta : {}),
      }
      const usdSparkline = sparklineMap[coinId] || []
      const ratio = values.usd > 0 ? values.ars / values.usd : 0
      return {
        id: coinId,
        symbol: meta.symbol,
        name: meta.name,
        color: meta.color,
        price_usd: values.usd,
        price_ars: values.ars,
        market_cap_usd: values.usd_market_cap,
        change_24h_usd: values.usd_24h_change,
        change_24h_ars: values.ars_24h_change,
        sparkline_usd: usdSparkline,
        sparkline_ars: usdSparkline.map((v: number) => v * ratio),
      }
    })

    // Sort by market cap descending
    prices.sort((a, b) => (b.market_cap_usd || 0) - (a.market_cap_usd || 0))

    return NextResponse.json({
      success: true,
      data: prices,
      source: "coingecko.com",
      fetched_at: new Date().toISOString(),
    })
  } catch (error: unknown) {
    logClientError("Error fetching from CoinGecko:", error)
    return NextResponse.json(
      { success: false, error: "No se pudo conectar con CoinGecko", message: getErrorMessage(error) },
      { status: 500 },
    )
  }
}
