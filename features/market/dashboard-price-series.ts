import type { CryptoPrice, ExchangeRate } from "@/lib/types"

/** Dashboard price history and provider fallbacks, kept on the server. */

export const DOLAR_CASA_TO_RATE_TYPE: Record<string, ExchangeRate["rate_type"]> = {
  oficial: "usd_oficial",
  cripto: "usd_crypto",
  tarjeta: "usd_tarjeta",
  bolsa: "usd_mep",
}

type DolarApiHistoricalRate = {
  venta: number
}

type ArgentinaDatosRate = {
  venta: number
}

type CoinMarketChartResponse = {
  prices: Array<[number, number]>
}

type CoinGeckoSimplePriceResponse = {
  [coinId: string]: {
    usd: number
    ars: number
    usd_market_cap: number
    usd_24h_change: number
    ars_24h_change: number
  }
}

export async function fetchLiveCryptoFallbackByIds(coinIds: string[]): Promise<CryptoPrice[]> {
  if (coinIds.length === 0) return []

  try {
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${coinIds.join(",")}&vs_currencies=usd,ars&include_24hr_change=true&include_market_cap=true`
    const res = await fetch(url, {
      next: { revalidate: 120 },
      headers: { Accept: "application/json" },
    })
    if (!res.ok) return []

    const data = (await res.json()) as CoinGeckoSimplePriceResponse
    const nowIso = new Date().toISOString()

    return Object.entries(data).map(([coinId, values]) => ({
      id: `live-${coinId}`,
      coin_id: coinId,
      symbol: coinId.toUpperCase(),
      name: coinId,
      price_usd: values.usd,
      price_ars: values.ars,
      market_cap_usd: values.usd_market_cap,
      change_24h_usd: values.usd_24h_change,
      change_24h_ars: values.ars_24h_change,
      recorded_at: nowIso.slice(0, 10),
      created_at: nowIso,
      updated_at: nowIso,
      sync_run_id: null,
    }))
  } catch {
    return []
  }
}

async function fetchArgentinaDatosSparkline(casa: string): Promise<number[]> {
  try {
    const res = await fetch(`https://api.argentinadatos.com/v1/cotizaciones/dolares/${casa}`, {
      next: { revalidate: 300 },
    })
    if (!res.ok) return []
    const payload = (await res.json()) as ArgentinaDatosRate[]
    if (!Array.isArray(payload)) return []
    return payload
      .slice(-30)
      .map((row) => row.venta)
      .filter((v): v is number => typeof v === "number")
  } catch {
    return []
  }
}

export async function fetchProviderExchangeSparklines() {
  const entries = await Promise.all(
    Object.entries(DOLAR_CASA_TO_RATE_TYPE).map(async ([casa, rateType]) => {
      try {
        const res = await fetch(`https://dolarapi.com/v1/dolares/${casa}?days=30`, {
          next: { revalidate: 300 },
        })
        if (res.ok) {
          const payload = (await res.json()) as DolarApiHistoricalRate[] | DolarApiHistoricalRate
          if (Array.isArray(payload)) {
            const values = payload
              .map((point) => point.venta)
              .filter((value): value is number => typeof value === "number")
              .slice(-30)
            if (values.length > 1) return [rateType, values] as const
          }
        }
      } catch {
        // fall through to argentinadatos
      }

      // Fallback: argentinadatos.com has reliable 30-day daily history
      const fallback = await fetchArgentinaDatosSparkline(casa)
      return [rateType, fallback] as const
    }),
  )

  return Object.fromEntries(entries) as Record<string, number[]>
}

export async function fetchProviderCryptoSparklines(snapshotPrices: CryptoPrice[]) {
  const fetchOne = async (price: CryptoPrice): Promise<[string, { usd: number[]; ars: number[] }]> => {
    try {
      const res = await fetch(
        `https://api.coingecko.com/api/v3/coins/${price.coin_id}/market_chart?vs_currency=usd&days=30&interval=daily`,
        {
          next: { revalidate: 120 },
          headers: { Accept: "application/json" },
        },
      )
      if (!res.ok) return [price.coin_id, { usd: [], ars: [] }]
      const chart = (await res.json()) as CoinMarketChartResponse
      const usd = (chart.prices || []).map((point) => point[1]).slice(-30)
      const ratio = price.price_usd > 0 ? price.price_ars / price.price_usd : 0
      const ars = usd.map((value) => value * ratio)
      return [price.coin_id, { usd, ars }]
    } catch {
      return [price.coin_id, { usd: [], ars: [] }]
    }
  }

  // Bounded concurrency keeps CoinGecko rate limits in check without serializing every coin.
  const entries: Array<[string, { usd: number[]; ars: number[] }]> = []
  const queue = [...snapshotPrices]
  const workers = Array.from({ length: Math.min(2, queue.length) }, async () => {
    while (queue.length > 0) {
      const price = queue.shift()
      if (price) entries.push(await fetchOne(price))
    }
  })
  await Promise.all(workers)

  return Object.fromEntries(entries) as Record<string, { usd: number[]; ars: number[] }>
}

function resolveSnapshotKey(price: CryptoPrice): string {
  if (price.sync_run_id) return `run:${price.sync_run_id}`

  const timestamp = new Date(price.created_at).getTime()
  if (Number.isFinite(timestamp)) {
    return String(Math.floor(timestamp / 1000) * 1000)
  }

  return `${price.recorded_at}-${price.id}`
}

export function getLatestCryptoSnapshot(history: CryptoPrice[]) {
  if (history.length === 0) {
    return { prices: [] as CryptoPrice[], latestTimestamp: null as string | null }
  }

  const grouped = new Map<string, CryptoPrice[]>()

  for (const entry of history) {
    const key = resolveSnapshotKey(entry)
    const current = grouped.get(key)
    if (current) {
      current.push(entry)
    } else {
      grouped.set(key, [entry])
    }
  }

  const latestGroup = Array.from(grouped.values()).sort((a, b) => {
    const aTs = new Date(a[0]?.created_at || 0).getTime()
    const bTs = new Date(b[0]?.created_at || 0).getTime()
    return bTs - aTs
  })[0]

  if (!latestGroup || latestGroup.length === 0) {
    return { prices: [] as CryptoPrice[], latestTimestamp: null as string | null }
  }

  const latestTimestamp = latestGroup[0]?.created_at || latestGroup[0]?.recorded_at || null

  return {
    prices: latestGroup,
    latestTimestamp,
  }
}

export function buildExchangeSparklineByType(history: ExchangeRate[], cutoffIso: string | undefined) {
  const cutoffTime = cutoffIso ? new Date(cutoffIso).getTime() : Number.POSITIVE_INFINITY
  const windowStartTime = cutoffTime - 30 * 24 * 60 * 60 * 1000
  const grouped = history.reduce(
    (acc, entry) => {
      const ts = new Date(entry.created_at).getTime()
      if (!Number.isFinite(ts) || ts > cutoffTime || ts < windowStartTime) return acc
      if (!acc[entry.rate_type]) acc[entry.rate_type] = []
      acc[entry.rate_type].push(entry)
      return acc
    },
    {} as Record<string, ExchangeRate[]>,
  )

  const valuesByType: Record<string, number[]> = {}
  for (const [rateType, entries] of Object.entries(grouped)) {
    // Keep only one point per day (the latest snapshot of that day), up to 30 days.
    const latestByDay = new Map<string, ExchangeRate>()
    for (const entry of entries) {
      const dayKey = entry.recorded_at
      const current = latestByDay.get(dayKey)
      if (!current || new Date(entry.created_at).getTime() > new Date(current.created_at).getTime()) {
        latestByDay.set(dayKey, entry)
      }
    }

    const dailyValues = Array.from(latestByDay.values())
      .sort((a, b) => new Date(a.recorded_at).getTime() - new Date(b.recorded_at).getTime())
      .map((entry) => entry.buy_rate)
      .slice(-30)

    if (dailyValues.length >= 2) {
      valuesByType[rateType] = dailyValues
      continue
    }

    // Fallback: use last 30 raw snapshots in the same window when daily data is too sparse.
    valuesByType[rateType] = entries
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
      .map((entry) => entry.buy_rate)
      .slice(-30)
  }

  return valuesByType
}

export function buildCryptoSparklineByCoin(history: CryptoPrice[], cutoffIso: string | null) {
  const sampleSeries = (values: number[], maxPoints = 30) => {
    if (values.length <= maxPoints) return values
    const sampled: number[] = []
    const step = (values.length - 1) / (maxPoints - 1)
    for (let i = 0; i < maxPoints; i++) {
      const index = Math.min(values.length - 1, Math.round(i * step))
      sampled.push(values[index])
    }
    return sampled
  }

  const cutoffTime = cutoffIso ? new Date(cutoffIso).getTime() : Number.POSITIVE_INFINITY
  const windowStartTime = cutoffTime - 30 * 24 * 60 * 60 * 1000
  const grouped = history.reduce(
    (acc, entry) => {
      const ts = new Date(entry.created_at).getTime()
      if (!Number.isFinite(ts) || ts > cutoffTime || ts < windowStartTime) return acc
      if (!acc[entry.coin_id]) acc[entry.coin_id] = []
      acc[entry.coin_id].push(entry)
      return acc
    },
    {} as Record<string, CryptoPrice[]>,
  )

  const sparklineByCoin: Record<string, { usd: number[]; ars: number[] }> = {}
  for (const [coinId, entries] of Object.entries(grouped)) {
    // Use raw snapshots within the 30-day window to preserve visible movement,
    // then downsample to 30 points for consistent rendering.
    const orderedRaw = entries.sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime())
    const rawUsd = orderedRaw.map((entry) => entry.price_usd)
    const rawArs = orderedRaw.map((entry) => entry.price_ars)

    sparklineByCoin[coinId] = {
      usd: sampleSeries(rawUsd.slice(-500)),
      ars: sampleSeries(rawArs.slice(-500)),
    }
  }

  return sparklineByCoin
}
