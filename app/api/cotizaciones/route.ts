import { NextResponse } from "next/server"
import { logClientError } from "@/lib/server-error-utils"
import { createAdminClient } from "@/lib/supabase/admin"

export const dynamic = "force-dynamic"

function getErrorMessage(error: unknown) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message
    if (typeof message === "string") return message
  }
  return "Error desconocido"
}

interface DolarApiRate {
  moneda: string
  casa: string
  nombre: string
  compra: number
  venta: number
  fechaActualizacion: string
}

type DolarApiHistoricalRate = {
  compra: number
  venta: number
  fechaActualizacion?: string
  fecha?: string
}

type SparklineResult = {
  values: number[]
  source: "dolarapi" | "fallback" | "none"
}

type ArgentinaDatosRate = {
  casa: string
  compra: number
  venta: number
  fecha: string
}

const ARGENTINA_DATOS_CASA_MAP: Record<string, string> = {
  oficial: "oficial",
  cripto: "cripto",
  tarjeta: "tarjeta",
  bolsa: "bolsa",
  blue: "blue",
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

async function fetchFallbackSparkline(casa: string): Promise<SparklineResult> {
  const mappedCasa = ARGENTINA_DATOS_CASA_MAP[casa]
  if (!mappedCasa) return { values: [], source: "none" }

  try {
    const res = await fetchWithRetry(`https://api.argentinadatos.com/v1/cotizaciones/dolares/${mappedCasa}`, {
      next: { revalidate: 300 },
    })
    if (!res || !res.ok) return { values: [], source: "none" }

    const payload = (await res.json()) as ArgentinaDatosRate[]
    if (!Array.isArray(payload)) return { values: [], source: "none" }

    const values = payload
      .slice(-30)
      .map((row) => row.venta)
      .filter((value) => typeof value === "number")

    return {
      values,
      source: values.length > 1 ? "fallback" : "none",
    }
  } catch {
    return { values: [], source: "none" }
  }
}

async function fetchProviderSparkline(casa: string): Promise<SparklineResult> {
  try {
    const res = await fetchWithRetry(`https://dolarapi.com/v1/dolares/${casa}?days=30`, {
      next: { revalidate: 300 },
    })
    if (!res || !res.ok) return fetchFallbackSparkline(casa)
    const payload = (await res.json()) as DolarApiHistoricalRate[] | DolarApiHistoricalRate
    const primary = Array.isArray(payload)
      ? payload
      .map((row) => row.venta)
      .filter((value) => typeof value === "number")
      .slice(-30)
      : []

    if (primary.length > 1) {
      return { values: primary, source: "dolarapi" }
    }

    return await fetchFallbackSparkline(casa)
  } catch {
    return await fetchFallbackSparkline(casa)
  }
}

// Map dolarapi.com "casa" to our rate_type
const CASA_MAP: Record<string, string> = {
  oficial: "usd_oficial",
  cripto: "usd_crypto",
  tarjeta: "usd_tarjeta",
  bolsa: "usd_mep", // "Bolsa" = MEP
}

export async function GET() {
  try {
    const response = await fetchWithRetry("https://dolarapi.com/v1/dolares", {
      next: { revalidate: 300 }, // cache 5 minutes
    })

    if (!response || !response.ok) {
      const supabase = createAdminClient()
      const { data: rows } = await supabase
        .from("exchange_rates")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(400)

      if (rows && rows.length > 0) {
        const latestByType = new Map<string, (typeof rows)[number]>()
        const historyByType = new Map<string, Array<(typeof rows)[number]>>()
        for (const row of rows) {
          if (!latestByType.has(row.rate_type)) latestByType.set(row.rate_type, row)
          const list = historyByType.get(row.rate_type) || []
          list.push(row)
          historyByType.set(row.rate_type, list)
        }

        const nameByType: Record<string, string> = {
          usd_oficial: "Oficial",
          usd_crypto: "Crypto",
          usd_tarjeta: "Tarjeta",
          usd_mep: "MEP",
        }

        const rates = ["usd_oficial", "usd_crypto", "usd_tarjeta", "usd_mep"]
          .map((rateType) => {
            const latest = latestByType.get(rateType)
            if (!latest) return null
            const history = (historyByType.get(rateType) || []).slice().reverse().slice(-30)
            return {
              rate_type: rateType,
              name: nameByType[rateType] || rateType,
              buy_rate: latest.buy_rate,
              sell_rate: latest.sell_rate,
              spread: latest.spread,
              updated_at: latest.created_at,
              source: "last-known-db",
              sparkline: history.map((point) => point.sell_rate),
              sparkline_source: "fallback",
            }
          })
          .filter(Boolean)

        return NextResponse.json({
          success: true,
          data: rates,
          source: "last-known-db",
          stale: true,
          warning: "Mostrando ultimo dato guardado: dolarapi no respondio tras varios reintentos.",
          fetched_at: new Date().toISOString(),
        })
      }

      return NextResponse.json(
        { error: "Error al obtener cotizaciones de dolarapi.com", status: response?.status || 502 },
        { status: 502 },
      )
    }

    const data: DolarApiRate[] = await response.json()

    // Transform to our format, only include the types we care about
    const rates = await Promise.all(
      data
      .filter((d) => CASA_MAP[d.casa])
      .map(async (d) => {
        const sparkline = await fetchProviderSparkline(d.casa)
        return {
          rate_type: CASA_MAP[d.casa],
          name: d.nombre,
          buy_rate: d.compra,
          sell_rate: d.venta,
          spread: d.venta - d.compra,
          updated_at: d.fechaActualizacion,
          source: "dolarapi.com",
          sparkline: sparkline.values,
          sparkline_source: sparkline.source,
        }
      }),
    )

    // Also include blue as extra info
    const blue = data.find((d) => d.casa === "blue")
    if (blue) {
      const blueSparkline = await fetchProviderSparkline("blue")
      rates.push({
        rate_type: "usd_blue",
        name: blue.nombre,
        buy_rate: blue.compra,
        sell_rate: blue.venta,
        spread: blue.venta - blue.compra,
        updated_at: blue.fechaActualizacion,
        source: "dolarapi.com",
        sparkline: blueSparkline.values,
        sparkline_source: blueSparkline.source,
      })
    }

    return NextResponse.json({
      success: true,
      data: rates,
      fetched_at: new Date().toISOString(),
    })
  } catch (error: unknown) {
    logClientError("Error fetching from dolarapi.com:", error)
    return NextResponse.json(
      { error: "No se pudo conectar con dolarapi.com", message: getErrorMessage(error) },
      { status: 500 },
    )
  }
}
