import "server-only"

import { revalidatePath } from "next/cache"
import { getCurrentProfile } from "@/features/people/profiles"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { getDateOnlyInTZ } from "@/lib/date-utils"
import { createAdminClient } from "@/lib/supabase/admin"
import { logServerError } from "@/lib/utils"
import { COIN_META, DEFAULT_TRACKED_CRYPTOS, collectTrackedCoinIds, parseCryptoMetadata, toFallbackName, toFallbackSymbol } from "./crypto"
import { fetchSyncResponse } from "./provider-response"

async function createAuthorizedSyncClient() {
  const profile = await getCurrentProfile()
  if (!profile || profile.deleted_at) throw new Error("No autenticado")
  if (profile.role !== "admin") throw new Error("Solo los administradores pueden sincronizar cotizaciones")
  return createAdminClient()
}

// Exchange rates
type ApiExchangeRate = {
  rate_type: string
  buy_rate: number
  sell_rate: number
  spread?: number
}

type DolarApiRate = {
  casa: string
  nombre: string
  compra: number
  venta: number
  fechaActualizacion: string
}

const DOLAR_CASA_MAP: Record<string, string> = {
  oficial: "usd_oficial",
  cripto: "usd_crypto",
  tarjeta: "usd_tarjeta",
  bolsa: "usd_mep",
}

function getErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message
    if (typeof message === "string" && message.trim()) return message
  }
  return fallback
}

export async function syncExchangeRatesFromAPI(options?: { syncRunId?: string }): Promise<{
  success: boolean
  rates?: { rate_type: string; buy_rate: number; sell_rate: number }[]
  error?: string
}> {
  try {
    const supabase = await createAuthorizedSyncClient()
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())

    const response = await fetchSyncResponse("https://dolarapi.com/v1/dolares", { cache: "no-store" })
    if (!response.ok) {
      return { success: false, error: "Error al conectar con la API de cotizaciones" }
    }

    const data = (await response.json()) as DolarApiRate[]
    const ratesToSave: ApiExchangeRate[] = data
      .filter((r) => DOLAR_CASA_MAP[r.casa])
      .map((r) => ({
        rate_type: DOLAR_CASA_MAP[r.casa],
        buy_rate: r.compra,
        sell_rate: r.venta,
        spread: r.venta - r.compra,
      }))

    if (ratesToSave.length === 0) {
      return { success: false, error: "No se encontraron cotizaciones válidas para guardar" }
    }

    // Insert all rates
    const inserts = ratesToSave.map((r) => ({
      rate_type: r.rate_type,
      buy_rate: r.buy_rate,
      sell_rate: r.sell_rate,
      spread: r.spread ?? r.sell_rate - r.buy_rate,
      source: "api",
      recorded_at: today,
      sync_run_id: options?.syncRunId ?? null,
    }))

    const { error } = await supabase.from("exchange_rates").insert(inserts)
    if (error) {
      return { success: false, error: error.message }
    }

    revalidatePath("/")
    revalidatePath("/cotizaciones")

    return {
      success: true,
      rates: ratesToSave.map((r) => ({
        rate_type: r.rate_type,
        buy_rate: r.buy_rate,
        sell_rate: r.sell_rate,
      })),
    }
  } catch (error: unknown) {
    logServerError("Error syncing exchange rates:", error)
    return { success: false, error: getErrorMessage(error, "Error inesperado al sincronizar") }
  }
}

// Tradable market and FCI prices
type MarketPriceRow = {
  asset_class: "stock" | "cedear" | "bond" | "fci"
  symbol: string
  price_ars: number
  pct_change: number | null
  recorded_at: string
  sync_run_id: string | null
}

// data912.com — free, unauthenticated BYMA market data. Live endpoints refresh
// every ~20s upstream; rate limit is 120 req/min, well within our sync cadence.
type Data912Row = { symbol: string; c: number; pct_change?: number }

async function fetchData912(endpoint: string): Promise<Data912Row[]> {
  const res = await fetchSyncResponse(`https://data912.com/live/${endpoint}`, { cache: "no-store" })
  if (!res.ok) throw new Error(`data912 ${endpoint} error ${res.status}`)
  const data = (await res.json()) as unknown
  if (!Array.isArray(data)) throw new Error(`data912 ${endpoint} returned non-array`)
  return data as Data912Row[]
}

/** Tickers actually held (open positions) for a quantity-based asset type, across all households. */
async function getHeldTickers(
  admin: ReturnType<typeof createAdminClient>,
  type: "stock" | "cedear" | "bond",
): Promise<string[]> {
  const { data } = await admin.from("assets").select("ticker").eq("type", type).eq("status", "open").not("ticker", "is", null)
  const set = new Set<string>()
  for (const row of (data ?? []) as { ticker: string | null }[]) {
    const t = row.ticker?.trim().toUpperCase()
    if (t) set.add(t)
  }
  return Array.from(set)
}

/** Fund names actually held for open FCI positions, across all households. */
async function getHeldFciNames(admin: ReturnType<typeof createAdminClient>): Promise<string[]> {
  const { data } = await admin.from("assets").select("name").eq("type", "fci").eq("status", "open")
  const set = new Set<string>()
  for (const row of (data ?? []) as { name: string | null }[]) {
    const n = row.name?.trim().toLowerCase()
    if (n) set.add(n)
  }
  return Array.from(set)
}

const STOCK_LIKE_ENDPOINTS: Record<"stock" | "cedear" | "bond", string> = {
  stock: "arg_stocks",
  cedear: "arg_cedears",
  bond: "arg_bonds",
}

/** Sync prices only for held market tickers. */
export async function syncMarketPricesFromAPI(
  options?: { syncRunId?: string },
): Promise<{ success: boolean; prices?: { asset_class: string; symbol: string; price_ars: number }[]; error?: string }> {
  try {
    const supabase = await createAuthorizedSyncClient()
    const admin = supabase
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())

    const rowsToInsert: MarketPriceRow[] = []
    const errors: string[] = []

    await Promise.all(
      (Object.entries(STOCK_LIKE_ENDPOINTS) as ["stock" | "cedear" | "bond", string][]).map(async ([assetClass, endpoint]) => {
        try {
          const held = await getHeldTickers(admin, assetClass)
          if (held.length === 0) return
          const heldSet = new Set(held)
          const rows = await fetchData912(endpoint)
          for (const row of rows) {
            const sym = row.symbol?.trim().toUpperCase()
            if (!sym || !heldSet.has(sym)) continue
            if (typeof row.c !== "number" || row.c <= 0) continue
            rowsToInsert.push({
              asset_class: assetClass,
              symbol: sym,
              price_ars: row.c,
              pct_change: typeof row.pct_change === "number" ? row.pct_change : null,
              recorded_at: today,
              sync_run_id: options?.syncRunId ?? null,
            })
          }
        } catch (err) {
          errors.push(`${assetClass}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }),
    )

    if (rowsToInsert.length === 0) {
      if (errors.length === Object.keys(STOCK_LIKE_ENDPOINTS).length) {
        return { success: false, error: errors.join("; ") }
      }
      return { success: true, prices: [] }
    }

    const { error } = await supabase.from("market_prices").insert(rowsToInsert)
    if (error) return { success: false, error: error.message }

    revalidatePath("/activos")

    return {
      success: true,
      prices: rowsToInsert.map(({ asset_class, symbol, price_ars }) => ({ asset_class, symbol, price_ars })),
    }
  } catch (error: unknown) {
    logServerError("Error syncing market prices:", error)
    return { success: false, error: getErrorMessage(error, "Error inesperado al sincronizar precios de mercado") }
  }
}

const FCI_CATEGORIES = ["mercadoDinero", "rentaVariable", "rentaFija", "rentaMixta"] as const

/**
 * Syncs live quota values (vcp) for held FCI (mutual fund) positions from
 * argentinadatos.com, matched by fund name since FCIs don't have tickers.
 */
export async function syncFciPricesFromAPI(
  options?: { syncRunId?: string },
): Promise<{ success: boolean; prices?: { symbol: string; price_ars: number }[]; error?: string }> {
  try {
    const supabase = await createAuthorizedSyncClient()
    const admin = supabase
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())

    const heldNames = await getHeldFciNames(admin)
    if (heldNames.length === 0) return { success: true, prices: [] }
    const heldSet = new Set(heldNames)

    const rowsToInsert: MarketPriceRow[] = []
    const errors: string[] = []

    await Promise.all(
      FCI_CATEGORIES.map(async (category) => {
        try {
          const res = await fetchSyncResponse(`https://api.argentinadatos.com/v1/finanzas/fci/${category}/ultimo`, { cache: "no-store" })
          if (!res.ok) throw new Error(`argentinadatos ${category} error ${res.status}`)
          const data = (await res.json()) as unknown
          if (!Array.isArray(data)) throw new Error(`argentinadatos ${category} returned non-array`)
          for (const row of data as { fondo?: string; vcp?: number }[]) {
            const name = row.fondo?.trim().toLowerCase()
            if (!name || !heldSet.has(name)) continue
            if (typeof row.vcp !== "number" || row.vcp <= 0) continue
            rowsToInsert.push({
              asset_class: "fci",
              symbol: row.fondo!.trim(),
              price_ars: row.vcp,
              pct_change: null,
              recorded_at: today,
              sync_run_id: options?.syncRunId ?? null,
            })
          }
        } catch (err) {
          errors.push(`${category}: ${err instanceof Error ? err.message : String(err)}`)
        }
      }),
    )

    if (rowsToInsert.length === 0) {
      if (errors.length === FCI_CATEGORIES.length) return { success: false, error: errors.join("; ") }
      return { success: true, prices: [] }
    }

    const { error } = await supabase.from("market_prices").insert(rowsToInsert)
    if (error) return { success: false, error: error.message }

    revalidatePath("/activos")

    return { success: true, prices: rowsToInsert.map(({ symbol, price_ars }) => ({ symbol, price_ars })) }
  } catch (error: unknown) {
    logServerError("Error syncing FCI prices:", error)
    return { success: false, error: getErrorMessage(error, "Error inesperado al sincronizar precios de FCI") }
  }
}

interface CoinGeckoPrice {
  usd: number
  ars: number
  usd_market_cap: number
  usd_24h_change: number
  ars_24h_change: number
}

export async function syncCryptoPricesFromAPI(
  coinIds?: string,
  options?: { syncRunId?: string; coinMetaOverrides?: Record<string, { symbol: string; name: string }> },
): Promise<{
  success: boolean
  prices?: { coin_id: string; symbol: string; name: string; price_usd: number; price_ars: number }[]
  error?: string
}> {
  try {
    const supabase = await createAuthorizedSyncClient()
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())
    const [personal, holdings] = await Promise.all([
      supabase.from("user_settings").select("key, value").in("key", ["tracked_cryptos", "custom_cryptos"]),
      supabase.from("assets").select("coin_id, ticker").eq("type", "crypto").eq("status", "open"),
    ])
    if (personal.error) throw personal.error
    if (holdings.error) throw holdings.error
    const coins = collectTrackedCoinIds([
      coinIds || DEFAULT_TRACKED_CRYPTOS,
      ...(personal.data ?? []).filter((row) => row.key === "tracked_cryptos").map((row) => row.value),
    ], (holdings.data ?? []).map((row) => row.coin_id || Object.entries(COIN_META).find(([, coin]) => coin.symbol === row.ticker?.trim().toUpperCase())?.[0] || null)).join(",")
    const personalMeta = Object.assign({}, ...(personal.data ?? []).filter((row) => row.key === "custom_cryptos").map((row) => parseCryptoMetadata(row.value)))
    options = { ...options, coinMetaOverrides: { ...personalMeta, ...options?.coinMetaOverrides } }

    const fetchPrices = async (coinList: string) => {
      const url = `https://api.coingecko.com/api/v3/simple/price?ids=${coinList}&vs_currencies=usd,ars&include_24hr_change=true&include_market_cap=true`
      return fetchSyncResponse(url, {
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

