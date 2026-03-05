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

async function fetchFallbackSparkline(casa: string): Promise<SparklineResult> {
  const mappedCasa = ARGENTINA_DATOS_CASA_MAP[casa]
  if (!mappedCasa) return { values: [], source: "none" }

  try {
    const res = await fetch(`https://api.argentinadatos.com/v1/cotizaciones/dolares/${mappedCasa}`, {
      next: { revalidate: 300 },
    })
    if (!res.ok) return { values: [], source: "none" }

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
    const res = await fetch(`https://dolarapi.com/v1/dolares/${casa}?days=30`, {
      next: { revalidate: 300 },
    })
    if (!res.ok) return fetchFallbackSparkline(casa)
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
    const response = await fetch("https://dolarapi.com/v1/dolares", {
      next: { revalidate: 300 }, // cache 5 minutes
    })

    if (!response.ok) {
      return NextResponse.json(
        { error: "Error al obtener cotizaciones de dolarapi.com", status: response.status },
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
