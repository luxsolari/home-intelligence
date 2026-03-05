import { NextResponse } from "next/server"
import { logClientError } from "@/lib/server-error-utils"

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
    const coins = searchParams.get("coins") || DEFAULT_COINS

    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${coins}&vs_currencies=usd,ars&include_24hr_change=true&include_market_cap=true`

    const response = await fetch(url, {
      next: { revalidate: 120 }, // cache 2 minutes
      headers: {
        Accept: "application/json",
      },
    })

    if (!response.ok) {
      if (response.status === 429) {
        return NextResponse.json(
          { success: false, error: "Limite de requests alcanzado en CoinGecko. Intenta en unos minutos." },
          { status: 429 },
        )
      }
      return NextResponse.json(
        { success: false, error: `Error de CoinGecko (${response.status})` },
        { status: 502 },
      )
    }

    const data: CoinGeckoResponse = await response.json()

    const sparklineEntries = await Promise.all(
      Object.keys(data).map(async (coinId) => {
        try {
          const chartRes = await fetch(
            `https://api.coingecko.com/api/v3/coins/${coinId}/market_chart?vs_currency=usd&days=30&interval=daily`,
            { next: { revalidate: 120 }, headers: { Accept: "application/json" } },
          )
          if (!chartRes.ok) return [coinId, []] as const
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
      const meta = COIN_META[coinId] || { symbol: coinId.toUpperCase(), name: coinId, color: "#888888" }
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
        sparkline_ars: usdSparkline.map((v) => v * ratio),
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
