import { NextResponse } from "next/server"

export const dynamic = "force-dynamic"

type CoinGeckoSearchResponse = {
  coins?: Array<{
    id: string
    symbol: string
    name: string
  }>
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url)
    const query = (searchParams.get("query") || "").trim()

    if (query.length < 2) {
      return NextResponse.json({ success: true, data: [] })
    }

    const res = await fetch(
      `https://api.coingecko.com/api/v3/search?query=${encodeURIComponent(query)}`,
      {
        next: { revalidate: 60 },
        headers: { Accept: "application/json" },
      },
    )

    if (!res.ok) {
      return NextResponse.json(
        { success: false, error: `Error de CoinGecko (${res.status})` },
        { status: 502 },
      )
    }

    const payload = (await res.json()) as CoinGeckoSearchResponse
    const data = (payload.coins || [])
      .slice(0, 12)
      .map((coin) => ({
        id: coin.id,
        symbol: coin.symbol.toUpperCase(),
        name: coin.name,
      }))

    return NextResponse.json({ success: true, data })
  } catch {
    return NextResponse.json(
      { success: false, error: "No se pudo buscar en CoinGecko" },
      { status: 500 },
    )
  }
}
