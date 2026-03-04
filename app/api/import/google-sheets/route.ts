import { NextRequest, NextResponse } from "next/server"

function getErrorMessage(error: unknown) {
  if (error && typeof error === "object" && "message" in error) {
    const message = (error as { message?: string }).message
    if (typeof message === "string") return message
  }
  return "Error desconocido"
}

// Extracts spreadsheet ID from various Google Sheets URL formats
function extractSpreadsheetId(url: string): string | null {
  const patterns = [
    /\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/,
    /\/d\/([a-zA-Z0-9-_]+)/,
    /key=([a-zA-Z0-9-_]+)/,
  ]

  for (const pattern of patterns) {
    const match = url.match(pattern)
    if (match) return match[1]
  }

  return null
}

// Fetches the list of sheet names/gids from the spreadsheet
async function fetchSheetList(spreadsheetId: string): Promise<{ name: string; gid: string }[]> {
  // Use the htmlview endpoint to scrape sheet tab names
  const htmlUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/htmlview`

  const response = await fetch(htmlUrl, {
    headers: { "User-Agent": "Mozilla/5.0" },
  })

  if (!response.ok) {
    throw new Error(`No se pudo acceder al spreadsheet. Verifica que sea publico. (${response.status})`)
  }

  const html = await response.text()

  // Parse sheet tabs from the HTML
  // Google Sheets HTML view contains sheet tab info in the page
  const sheets: { name: string; gid: string }[] = []

  // Look for sheet tab links with gid parameter
  const tabRegex = /id="sheet-button-(\d+)"[^>]*>([^<]+)</g
  let match

  while ((match = tabRegex.exec(html)) !== null) {
    sheets.push({
      gid: match[1],
      name: match[2].trim(),
    })
  }

  // Alternative pattern: look for sheet menu items
  if (sheets.length === 0) {
    const altRegex = /gid=(\d+)[^"]*"[^>]*>([^<]*sheet[^<]*|[^<]+)</gi
    while ((match = altRegex.exec(html)) !== null) {
      const name = match[2].trim()
      if (name && !sheets.some((s) => s.gid === match![1])) {
        sheets.push({ gid: match[1], name })
      }
    }
  }

  // If still no sheets found, try the data attribute pattern
  if (sheets.length === 0) {
    const dataRegex = /"sheet-menu"[^]*?gid[=:](\d+)[^]*?>([\w\s]+)</gi
    while ((match = dataRegex.exec(html)) !== null) {
      sheets.push({ gid: match[1], name: match[2].trim() })
    }
  }

  // Fallback: at minimum there's always a first sheet with gid=0
  if (sheets.length === 0) {
    sheets.push({ gid: "0", name: "Hoja 1" })
  }

  return sheets
}

// Fetches a single sheet as CSV content
async function fetchSheetCSV(spreadsheetId: string, gid: string): Promise<string> {
  const csvUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}/export?format=csv&gid=${gid}`

  const response = await fetch(csvUrl, {
    headers: { "User-Agent": "Mozilla/5.0" },
    redirect: "follow",
  })

  if (!response.ok) {
    throw new Error(`No se pudo descargar la hoja (gid=${gid}). Status: ${response.status}`)
  }

  const text = await response.text()

  // Google sometimes returns an HTML login page instead of CSV
  if (text.includes("<!DOCTYPE html>") || text.includes("Sign in - Google Accounts")) {
    throw new Error("El spreadsheet requiere autenticacion. Asegurate de que sea publico: Archivo > Compartir > Cualquier persona con el enlace")
  }

  return text
}

// GET: Fetch sheet list for a given spreadsheet URL
export async function GET(request: NextRequest) {
  const url = request.nextUrl.searchParams.get("url")

  if (!url) {
    return NextResponse.json({ error: "URL del spreadsheet requerida" }, { status: 400 })
  }

  const spreadsheetId = extractSpreadsheetId(url)
  if (!spreadsheetId) {
    return NextResponse.json({ error: "URL de Google Sheets invalida" }, { status: 400 })
  }

  try {
    const sheets = await fetchSheetList(spreadsheetId)
    return NextResponse.json({ spreadsheetId, sheets })
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 })
  }
}

// POST: Download specific sheets as CSV
export async function POST(request: NextRequest) {
  const body = await request.json()
  const { spreadsheetId, gids } = body as { spreadsheetId: string; gids: string[] }

  if (!spreadsheetId || !gids || gids.length === 0) {
    return NextResponse.json({ error: "spreadsheetId y gids son requeridos" }, { status: 400 })
  }

  try {
    const results: { gid: string; csv: string; error?: string }[] = []

    for (const gid of gids) {
      try {
        const csv = await fetchSheetCSV(spreadsheetId, gid)
        results.push({ gid, csv })
      } catch (error: unknown) {
        results.push({ gid, csv: "", error: getErrorMessage(error) })
      }
    }

    return NextResponse.json({ results })
  } catch (error: unknown) {
    return NextResponse.json({ error: getErrorMessage(error) }, { status: 500 })
  }
}
