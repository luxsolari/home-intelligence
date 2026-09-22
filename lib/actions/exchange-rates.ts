"use server"

import { createClient } from "@/lib/supabase/server"
import { createAdminClient } from "@/lib/supabase/admin"
import { revalidatePath } from "next/cache"
import type { ExchangeRate } from "@/lib/types"
import { logServerError } from "@/lib/server-error-utils"
import { getDateOnlyInTZ } from "@/lib/date-utils"
import { getHouseholdTimezone } from "@/lib/actions/settings"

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
