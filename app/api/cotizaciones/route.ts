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
    const rates = data
      .filter((d) => CASA_MAP[d.casa])
      .map((d) => ({
        rate_type: CASA_MAP[d.casa],
        name: d.nombre,
        buy_rate: d.compra,
        sell_rate: d.venta,
        spread: d.venta - d.compra,
        updated_at: d.fechaActualizacion,
        source: "dolarapi.com",
      }))

    // Also include blue as extra info
    const blue = data.find((d) => d.casa === "blue")
    if (blue) {
      rates.push({
        rate_type: "usd_blue",
        name: blue.nombre,
        buy_rate: blue.compra,
        sell_rate: blue.venta,
        spread: blue.venta - blue.compra,
        updated_at: blue.fechaActualizacion,
        source: "dolarapi.com",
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
