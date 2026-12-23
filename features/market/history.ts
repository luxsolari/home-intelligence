import "server-only"

import { addDaysToDateOnly, getDateOnlyInTZ } from "@/lib/date-utils"
import { logServerError } from "@/lib/utils"
import { createAdminClient } from "@/lib/supabase/admin"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { COIN_META, DEFAULT_TRACKED_CRYPTOS, collectTrackedCoinIds, parseCryptoMetadata } from "./crypto"
import { fetchSyncResponse } from "./provider-response"

const DOLAR_CASA_MAP: Record<string, string> = {
  oficial: "usd_oficial",
  cripto: "usd_crypto",
  tarjeta: "usd_tarjeta",
  bolsa: "usd_mep",
}

type HistoryPointRow = {
  kind: "exchange_rate" | "crypto"
  series_key: string
  point_date: string
  value_usd: number | null
  value_ars: number | null
  source: string
  fetched_at: string
}

export interface ProviderHistorySyncResult {
  success: boolean
  skipped?: boolean
  exchangeSeries?: number
  cryptoSeries?: number
  points?: number
  error?: string
}

async function mapWithConcurrency<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let nextIndex = 0
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (nextIndex < items.length) {
      const index = nextIndex++
      results[index] = await worker(items[index])
    }
  })
  await Promise.all(workers)
  return results
}

function historyDaysBucket(retentionDays: number): number {
  if (retentionDays <= 30) return 30
  if (retentionDays <= 90) return 90
  if (retentionDays <= 180) return 180
  return 365
}

function isValidDateOnly(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value)
}

async function fetchExchangeHistoryRows(today: string, cutoff: string, fetchedAt: string): Promise<{ rows: HistoryPointRow[]; series: number }> {
  const entries = await mapWithConcurrency(Object.entries(DOLAR_CASA_MAP), 2, async ([casa, rateType]) => {
    try {
      const response = await fetchSyncResponse(`https://api.argentinadatos.com/v1/cotizaciones/dolares/${casa}`, {
        cache: "no-store",
      })
      if (!response.ok) return { rateType, rows: [] as HistoryPointRow[] }
      const payload = await response.json() as unknown
      if (!Array.isArray(payload)) return { rateType, rows: [] as HistoryPointRow[] }
      const byDate = new Map<string, number>()
      for (const item of payload as Array<{ fecha?: unknown; venta?: unknown }>) {
        const date = typeof item?.fecha === "string" ? item.fecha : ""
        const value = typeof item?.venta === "number" ? item.venta : Number.NaN
        if (!isValidDateOnly(date) || !Number.isFinite(value) || value <= 0) continue
        byDate.set(date, value)
      }
      const rows: HistoryPointRow[] = []
      for (const [pointDate, value] of byDate) {
        if (pointDate < cutoff || pointDate > today) continue
        rows.push({
          kind: "exchange_rate",
          series_key: rateType,
          point_date: pointDate,
          value_usd: null,
          value_ars: value,
          source: "argentinadatos",
          fetched_at: fetchedAt,
        })
      }
      return { rateType, rows }
    } catch (error) {
      logServerError(`Error fetching ${casa} provider history:`, error)
      return { rateType, rows: [] as HistoryPointRow[] }
    }
  })
  return { rows: entries.flatMap((entry) => entry.rows), series: entries.filter((entry) => entry.rows.length > 0).length }
}

async function fetchCryptoHistoryRows(
  coinIds: string[],
  today: string,
  cutoff: string,
  retentionDays: number,
  fetchedAt: string,
): Promise<{ rows: HistoryPointRow[]; series: number }> {
  const days = historyDaysBucket(retentionDays)
  const entries = await mapWithConcurrency(coinIds, 2, async (coinId) => {
    try {
      const response = await fetchSyncResponse(
        `https://api.coingecko.com/api/v3/coins/${encodeURIComponent(coinId)}/market_chart?vs_currency=usd&days=${days}&interval=daily`,
        { cache: "no-store", headers: { Accept: "application/json" } },
      )
      if (!response.ok) return { coinId, rows: [] as HistoryPointRow[] }
      const payload = await response.json() as { prices?: Array<[number, number]> }
      if (!Array.isArray(payload.prices)) return { coinId, rows: [] as HistoryPointRow[] }
      const byDate = new Map<string, number>()
      for (const point of payload.prices) {
        if (!Array.isArray(point) || point.length < 2) continue
        const timestamp = Number(point[0])
        const value = Number(point[1])
        if (!Number.isFinite(timestamp) || !Number.isFinite(value) || value <= 0) continue
        const pointDate = new Date(timestamp).toISOString().slice(0, 10)
        if (!isValidDateOnly(pointDate) || pointDate < cutoff || pointDate > today) continue
        byDate.set(pointDate, value)
      }
      const rows: HistoryPointRow[] = [...byDate.entries()].map(([pointDate, value]) => ({
        kind: "crypto",
        series_key: coinId,
        point_date: pointDate,
        value_usd: value,
        value_ars: null,
        source: "coingecko",
        fetched_at: fetchedAt,
      }))
      return { coinId, rows }
    } catch (error) {
      logServerError(`Error fetching crypto history for ${coinId}:`, error)
      return { coinId, rows: [] as HistoryPointRow[] }
    }
  })
  return { rows: entries.flatMap((entry) => entry.rows), series: entries.filter((entry) => entry.rows.length > 0).length }
}

async function resolveCryptoHistoryCoinIds(
  admin: ReturnType<typeof createAdminClient>,
  explicitCoinIds?: string,
): Promise<string[]> {
  const [personal, holdings] = await Promise.all([
    admin.from("user_settings").select("key, value").in("key", ["tracked_cryptos", "custom_cryptos"]),
    admin.from("assets").select("coin_id, ticker").eq("type", "crypto").eq("status", "open"),
  ])
  const meta: Record<string, { symbol: string; name: string }> = Object.assign(
    {},
    ...((personal.data ?? []) as Array<{ key: string; value: string | null }>)
      .filter((row) => row.key === "custom_cryptos" && row.value)
      .map((row) => parseCryptoMetadata(row.value)),
  )
  return collectTrackedCoinIds(
    [
      explicitCoinIds || DEFAULT_TRACKED_CRYPTOS,
      ...((personal.data ?? []) as Array<{ key: string; value: string | null }>)
        .filter((row) => row.key === "tracked_cryptos")
        .map((row) => row.value),
    ],
    ((holdings.data ?? []) as Array<{ coin_id: string | null; ticker: string | null }>)
      .map((row) => row.coin_id || Object.entries({ ...COIN_META, ...meta }).find(([, coin]) => coin.symbol === row.ticker?.trim().toUpperCase())?.[0] || null),
  )
}

export async function syncProviderMarketHistory(options: {
  retentionDays: number
  coinIds?: string
}): Promise<ProviderHistorySyncResult> {
  try {
    const admin = createAdminClient()
    const timezone = await getHouseholdTimezone()
    const today = getDateOnlyInTZ(new Date(), timezone)
    const retentionDays = Math.min(365, Math.max(7, options.retentionDays))
    const cutoff = addDaysToDateOnly(today, -(retentionDays - 1)) ?? today
    const fetchedAt = new Date().toISOString()

    const coinIds = await resolveCryptoHistoryCoinIds(admin, options.coinIds)
    const [exchange, crypto] = await Promise.all([
      fetchExchangeHistoryRows(today, cutoff, fetchedAt),
      fetchCryptoHistoryRows(coinIds, today, cutoff, retentionDays, fetchedAt),
    ])
    const rows = [...exchange.rows, ...crypto.rows]
    if (rows.length === 0) {
      return { success: false, error: "No se obtuvo historial de proveedores" }
    }
    for (let offset = 0; offset < rows.length; offset += 500) {
      const { error } = await admin
        .from("market_history_points")
        .upsert(rows.slice(offset, offset + 500), { onConflict: "kind,series_key,point_date" })
      if (error) return { success: false, error: error.message, points: offset }
    }
    const { error: pruneError } = await admin
      .from("market_history_points")
      .delete()
      .lt("point_date", cutoff)
    if (pruneError) return { success: false, error: pruneError.message, points: rows.length }

    return {
      success: true,
      exchangeSeries: exchange.series,
      cryptoSeries: crypto.series,
      points: rows.length,
    }
  } catch (error) {
    logServerError("Error syncing provider market history:", error)
    return { success: false, error: error instanceof Error ? error.message : "Error inesperado al sincronizar historial" }
  }
}
