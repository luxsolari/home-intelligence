"use server"

import { revalidatePath } from "next/cache"
import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { getDateOnlyInTZ } from "@/lib/date-utils"
import { getHouseholdTimezone } from "@/features/settings/actions"
import { logServerError } from "@/lib/server-error-utils"
import type { ExchangeRate } from "@/lib/types"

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

export async function syncExchangeRatesFromAPI(options?: { syncRunId?: string; useAdmin?: boolean }): Promise<{
  success: boolean
  rates?: { rate_type: string; buy_rate: number; sell_rate: number }[]
  error?: string
}> {
  try {
    const supabase = options?.useAdmin ? createAdminClient() : await createClient()
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())

    const response = await fetch("https://dolarapi.com/v1/dolares", { cache: "no-store" })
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
  const res = await fetch(`https://data912.com/live/${endpoint}`, { cache: "no-store" })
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

/**
 * Syncs live prices for stock/cedear/bond positions from data912.com.
 * Only fetches tickers actually held (queried fresh each run) — no separate
 * tracked-tickers setting to maintain, and the table never bloats with
 * instruments nobody owns.
 */
export async function syncMarketPricesFromAPI(
  options?: { syncRunId?: string; useAdmin?: boolean },
): Promise<{ success: boolean; prices?: { asset_class: string; symbol: string; price_ars: number }[]; error?: string }> {
  try {
    const supabase = options?.useAdmin ? createAdminClient() : await createClient()
    const admin = createAdminClient()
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
  options?: { syncRunId?: string; useAdmin?: boolean },
): Promise<{ success: boolean; prices?: { symbol: string; price_ars: number }[]; error?: string }> {
  try {
    const supabase = options?.useAdmin ? createAdminClient() : await createClient()
    const admin = createAdminClient()
    const today = getDateOnlyInTZ(new Date(), await getHouseholdTimezone())

    const heldNames = await getHeldFciNames(admin)
    if (heldNames.length === 0) return { success: true, prices: [] }
    const heldSet = new Set(heldNames)

    const rowsToInsert: MarketPriceRow[] = []
    const errors: string[] = []

    await Promise.all(
      FCI_CATEGORIES.map(async (category) => {
        try {
          const res = await fetch(`https://api.argentinadatos.com/v1/finanzas/fci/${category}/ultimo`, { cache: "no-store" })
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
