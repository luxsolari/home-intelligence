export interface ParsedCSV {
  headers: string[]
  rows: Record<string, string>[]
}

export function parseCSV(text: string): ParsedCSV {
  const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "")

  if (lines.length === 0) {
    return { headers: [], rows: [] }
  }

  // Detect delimiter (comma, semicolon, or tab)
  const firstLine = lines[0]
  let delimiter = ","
  if (firstLine.split(";").length > firstLine.split(",").length) {
    delimiter = ";"
  } else if (firstLine.split("\t").length > firstLine.split(",").length) {
    delimiter = "\t"
  }

  const headers = parseLine(firstLine, delimiter).map((h) => h.trim())
  const rows: Record<string, string>[] = []

  for (let i = 1; i < lines.length; i++) {
    const values = parseLine(lines[i], delimiter)
    // Skip fully empty rows
    if (values.every((v) => !v.trim())) continue
    const row: Record<string, string> = {}
    headers.forEach((header, index) => {
      row[header] = (values[index] || "").trim()
    })
    rows.push(row)
  }

  return { headers, rows }
}

function parseLine(line: string, delimiter: string): string[] {
  const result: string[] = []
  let current = ""
  let inQuotes = false

  for (let i = 0; i < line.length; i++) {
    const char = line[i]

    if (char === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"'
        i++
      } else {
        inQuotes = !inQuotes
      }
    } else if (char === delimiter && !inQuotes) {
      result.push(current)
      current = ""
    } else {
      current += char
    }
  }
  result.push(current)

  return result
}

export function parseNumber(value: string): number {
  if (!value || value.trim() === "" || value.trim() === "-" || value.trim() === "$") return 0
  // Remove currency symbols, spaces, and trim
  const cleaned = value
    .replace(/\$/g, "")
    .replace(/\s/g, "")
    .trim()

  if (!cleaned || cleaned === "-") return 0

  // Argentine format: "11.700,92" or "1.234.567,89"
  // Check if has comma as decimal separator (Argentine style)
  if (cleaned.includes(",")) {
    // "11.700,92" -> remove dots as thousands sep, replace comma with dot
    return parseFloat(cleaned.replace(/\./g, "").replace(",", ".")) || 0
  }

  // Check if dots are thousands separators (no comma present)
  // "11.700" could be 11700 or 11.7 - if multiple dots, they're thousands
  const dotCount = (cleaned.match(/\./g) || []).length
  if (dotCount > 1) {
    // "1.234.567" -> all dots are thousands separators
    return parseFloat(cleaned.replace(/\./g, "")) || 0
  }

  // Single dot: check context. If 3 digits after dot and no decimals expected, it's thousands
  // "11.700" -> likely 11700 in Argentine context
  if (dotCount === 1) {
    const parts = cleaned.split(".")
    if (parts[1] && parts[1].length === 3) {
      // Likely a thousands separator: "11.700" = 11700
      return parseFloat(cleaned.replace(".", "")) || 0
    }
  }

  return parseFloat(cleaned) || 0
}

// Map transaction types from sheet format to DB format
const TYPE_MAP: Record<string, string> = {
  "1 - gasto": "expense",
  "1 - gastos": "expense",
  gasto: "expense",
  gastos: "expense",
  expense: "expense",
  "2 - sueldo": "income",
  "2 - ingreso": "income",
  sueldo: "income",
  ingreso: "income",
  ingresos: "income",
  income: "income",
  "3 - aguinaldo": "income",
  aguinaldo: "income",
  "4 - extraordinario": "income",
  extraordinario: "income",
  "5 - transfer. de ahorro": "transfer",
  "5 - transferencia": "transfer",
  transfer: "transfer",
  transferencia: "transfer",
  transferencias: "transfer",
}

export function normalizeTransactionType(raw: string): string {
  if (!raw) return "expense"
  const key = raw.toLowerCase().trim()
  return TYPE_MAP[key] || "expense"
}

// Category name normalization for matching
const CATEGORY_ALIASES: Record<string, string> = {
  alquiler: "Alquiler",
  "alquiler magariños": "Alquiler",
  abl: "ABL",
  luz: "Luz",
  gas: "Gas",
  agua: "Agua",
  amex: "AMEX",
  "visa brubank": "Visa Brubank",
  "visa santander": "Visa Santander",
  "master santander": "Master Santander",
  "tarjetas de credito": "AMEX",
  "tarjetas de cre...": "AMEX",
  "tarjetas de cré...": "AMEX",
  prestamos: "Prestamos",
  préstamos: "Prestamos",
  "ayudas/asistencias": "Ayudas/Asistencias",
  asistencias: "Ayudas/Asistencias",
  "compras y cursos": "Compras y Cursos",
  "gastos con debito/extracciones": "Gastos con Debito/Extracciones",
  "gastos con débito/extracciones": "Gastos con Debito/Extracciones",
  sueldo: "Sueldo",
  aguinaldo: "Aguinaldo",
  extraordinarios: "Extraordinarios",
  "saldo mes anterior": "Saldo Mes Anterior",
  "transf. a otras cuentas": "Transf. a Otras Cuentas",
  "transf. a ahorros": "Transf. a Reservas",
  "transf. desde ahorros": "Transf. desde Reservas",
  // Rubros de La Libretita
  casa: "Alquiler",
  trabajo: "Sueldo",
  otros: "Gastos con Debito/Extracciones",
  "programación": "Compras y Cursos",
  programacion: "Compras y Cursos",
  fotos: "Compras y Cursos",
  genai: "Compras y Cursos",
  productividad: "Compras y Cursos",
  streaming: "Compras y Cursos",
  storage: "Compras y Cursos",
  compras: "Compras y Cursos",
  web: "Compras y Cursos",
}

export function normalizeCategory(raw: string): string {
  if (!raw) return ""
  const key = raw.toLowerCase().trim()
  return CATEGORY_ALIASES[key] || raw.trim()
}

// Transformer for the "Caja" sheet (pivoted: months as columns, categories as rows)
// Returns flat ImportRow-compatible objects
export interface CajaTransaction {
  description: string
  amount_ars: number
  amount_usd_oficial: number
  amount_usd_crypto: number
  transaction_type: string
  transaction_date: string
  category_name: string
  notes: string
}

const MONTHS_ES: Record<string, number> = {
  enero: 1, febrero: 2, marzo: 3, abril: 4, mayo: 5, junio: 6,
  julio: 7, agosto: 8, septiembre: 9, octubre: 10, noviembre: 11, diciembre: 12,
}

const SKIP_ROWS = new Set([
  "total gastos", "total ingresos", "total transferencias", "balance",
  "gastos", "ingresos", "transferencias",
  "tarjetas de credito", "tarjetas de crédito",
])

const SECTION_TYPE_MAP: Record<string, string> = {
  gastos: "expense",
  ingresos: "income",
  transferencias: "transfer",
}

export function parseCajaSheet(text: string): CajaTransaction[] {
  const parsed = parseCSV(text)
  if (parsed.rows.length === 0) return []

  // The Caja sheet has a specific structure:
  // Row 0-3: metadata (year, veraz, week info)
  // Row 4 (header row in CSV): GASTOS | ARS | USD (Oficial) | USD (Crypto) | ARS | ... (repeats per month)
  // The actual CSV headers from parseCSV may be the first row of data
  // We need to detect month headers and the sub-column pattern

  const transactions: CajaTransaction[] = []
  let currentSection: string = "expense" // default

  // Detect month columns from headers
  // Headers pattern: first col is category name, then triplets of (ARS, USD Oficial, USD Crypto) per month
  // We need to find the months row first

  // Strategy: look through all rows for month patterns like "enero/2026"
  // Find month columns - look for "mes/año" patterns in the header row
  const monthColumns: { month: number; year: number; arsCol: number; usdOficialCol: number; usdCryptoCol: number }[] = []

  // Check headers for month patterns
  for (let i = 0; i < parsed.headers.length; i++) {
    const header = parsed.headers[i].toLowerCase().trim()
    const monthMatch = header.match(/^(\w+)\/(\d{4})$/)
    if (monthMatch) {
      const monthNum = MONTHS_ES[monthMatch[1]]
      const year = parseInt(monthMatch[2])
      if (monthNum && year) {
        // This column and the next 2 are ARS, USD Oficial, USD Crypto
        // But the header row might have ARS/USD labels in sub-row
        // For Caja export, the month header spans 3 columns
        monthColumns.push({
          month: monthNum,
          year,
          arsCol: i,
          usdOficialCol: i + 1,
          usdCryptoCol: i + 2,
        })
      }
    }
  }

  // If no months found in headers, try to detect from data structure
  // The Caja sheet when exported might have different structures
  if (monthColumns.length === 0) {
    // Fallback: look for columns with "ARS", "USD" patterns
    // Try finding triplet columns manually from header names
    for (let i = 0; i < parsed.rows.length; i++) {
      const row = parsed.rows[i]
      const values = Object.values(row)

      for (let j = 0; j < values.length; j++) {
        const val = values[j].toLowerCase().trim()
        const monthMatch = val.match(/^(\w+)\/(\d{4})$/)
        if (monthMatch && MONTHS_ES[monthMatch[1]]) {
          const monthNum = MONTHS_ES[monthMatch[1]]
          const year = parseInt(monthMatch[2])
          // The data columns start after the section headers
          monthColumns.push({
            month: monthNum,
            year,
            arsCol: j,
            usdOficialCol: j + 1,
            usdCryptoCol: j + 2,
          })
        }
      }
      if (monthColumns.length > 0) break
    }
  }

  // If still no months detected, this isn't a Caja-format file
  if (monthColumns.length === 0) return []

  // Process data rows
  for (const row of parsed.rows) {
    const values = Object.values(row)
    const categoryRaw = (values[0] || "").trim()
    const categoryLower = categoryRaw.toLowerCase()

    // Detect section changes
    if (categoryLower === "gastos" || categoryLower === "ingresos" || categoryLower === "transferencias") {
      currentSection = SECTION_TYPE_MAP[categoryLower] || "expense"
      continue
    }

    // Skip total rows, empty rows, and metadata
    if (SKIP_ROWS.has(categoryLower) || !categoryRaw || categoryLower.includes("total")) continue
    if (categoryLower.includes("#div") || categoryLower.includes("salud") || categoryLower.includes("%")) continue

    const normalizedCat = normalizeCategory(categoryRaw)

    // Extract data for each month
    for (const mc of monthColumns) {
      const arsVal = values[mc.arsCol] || ""
      const usdOficialVal = values[mc.usdOficialCol] || ""
      const usdCryptoVal = values[mc.usdCryptoCol] || ""

      const ars = parseNumber(arsVal)
      const usdOficial = parseNumber(usdOficialVal)
      const usdCrypto = parseNumber(usdCryptoVal)

      // Skip if all amounts are 0
      if (ars === 0 && usdOficial === 0 && usdCrypto === 0) continue

      // Use the 15th of the month as default date
      const dateStr = `${mc.year}-${String(mc.month).padStart(2, "0")}-15`

      transactions.push({
        description: normalizedCat,
        amount_ars: Math.abs(ars),
        amount_usd_oficial: Math.abs(usdOficial),
        amount_usd_crypto: Math.abs(usdCrypto),
        transaction_type: currentSection,
        transaction_date: dateStr,
        category_name: normalizedCat,
        notes: `Importado desde Hoja Caja - ${categoryRaw}`,
      })
    }
  }

  return transactions
}

// Detect if CSV content looks like a Caja sheet export
export function isCajaFormat(headers: string[], rows: Record<string, string>[]): boolean {
  // Check if headers or first rows contain month/year patterns
  const allText = [...headers, ...rows.slice(0, 5).flatMap((r) => Object.values(r))].join(" ").toLowerCase()
  const hasMonthPattern = /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\/\d{4}\b/.test(allText)
  const hasSectionHeaders = allText.includes("gastos") && (allText.includes("ingresos") || allText.includes("sueldo"))
  const hasArsUsdColumns = allText.includes("ars") && allText.includes("usd")

  return hasMonthPattern && (hasSectionHeaders || hasArsUsdColumns)
}

// --- Subscription sheet parser ---

export interface ParsedSubscription {
  service_name: string
  category: string
  description: string
  cost_usd: number
  cost_ars: number
  period: string
  payment_method: string
  is_active: boolean
}

// Detect if CSV looks like the Suscripciones/Herramientas sheet
export function isSubscriptionFormat(headers: string[]): boolean {
  const allHeaders = headers.join(" ").toLowerCase()
  // Look for subscription-specific columns
  const hasServiceCol = allHeaders.includes("herramienta") || allHeaders.includes("servicio") || allHeaders.includes("service")
  const hasCostCol = allHeaders.includes("costo") || allHeaders.includes("precio") || allHeaders.includes("usd") || allHeaders.includes("monto")
  const hasPeriodCol = allHeaders.includes("periodicidad") || allHeaders.includes("periodo") || allHeaders.includes("period") || allHeaders.includes("frecuencia")
  const hasRubroCol = allHeaders.includes("rubro") || allHeaders.includes("categoria") || allHeaders.includes("category")

  return hasServiceCol && (hasCostCol || hasPeriodCol) && hasRubroCol
}

// Parse subscription sheet with auto-mapping
export function parseSubscriptionSheet(headers: string[], rows: Record<string, string>[]): ParsedSubscription[] {
  // Auto-detect column mapping
  const colMap: Record<string, string> = {}
  const aliases: Record<string, string[]> = {
    service_name: ["herramienta", "servicio", "service", "nombre", "suscripcion", "suscripción"],
    category: ["rubro", "categoria", "categoría", "category"],
    description: ["descripcion", "descripción", "observaciones", "notas", "detalle", "uso"],
    cost_usd: ["costo usd", "usd", "precio usd", "monto usd", "cost_usd", "dolares", "dólares"],
    cost_ars: ["costo ars", "ars", "precio ars", "monto ars", "cost_ars", "pesos"],
    period: ["periodicidad", "periodo", "período", "period", "frecuencia"],
    payment_method: ["tarjeta", "medio de pago", "medio_pago", "payment", "pago", "metodo de pago"],
    is_active: ["activo", "estado", "active", "status", "habilitado"],
  }

  for (const header of headers) {
    const h = header.toLowerCase().trim()
    for (const [field, names] of Object.entries(aliases)) {
      if (names.some((n) => h === n || h.includes(n))) {
        if (!colMap[field]) colMap[field] = header
      }
    }
  }

  return rows
    .map((row) => {
      const name = row[colMap.service_name] || ""
      if (!name.trim()) return null

      const activeRaw = colMap.is_active ? (row[colMap.is_active] || "").toLowerCase().trim() : ""
      const isActive = activeRaw === "" || activeRaw === "si" || activeRaw === "sí" || activeRaw === "yes" || activeRaw === "true" || activeRaw === "activo" || activeRaw === "1"

      return {
        service_name: name.trim(),
        category: colMap.category ? (row[colMap.category] || "").trim() : "",
        description: colMap.description ? (row[colMap.description] || "").trim() : "",
        cost_usd: parseNumber(colMap.cost_usd ? row[colMap.cost_usd] || "0" : "0"),
        cost_ars: parseNumber(colMap.cost_ars ? row[colMap.cost_ars] || "0" : "0"),
        period: colMap.period ? (row[colMap.period] || "monthly").trim() : "monthly",
        payment_method: colMap.payment_method ? (row[colMap.payment_method] || "").trim() : "",
        is_active: isActive,
      }
    })
    .filter((r): r is ParsedSubscription => r !== null && (r.cost_usd > 0 || r.cost_ars > 0 || r.service_name !== ""))
}

export const TEMPLATE_CSV = `description;amount_ars;amount_usd_oficial;amount_usd_crypto;transaction_type;transaction_date;category_name;notes;account_id;account_name;account_type;account_currency;account_impacts_balance;destination_account_id;destination_account_name;destination_account_type;destination_account_currency;destination_account_impacts_balance;is_balance_deducting;transfer_direction;is_projected
Alquiler Enero;300000;209.79;200.09;expense;2025-01-15;Alquiler;Pago mensual;;Banco ARS;bank;ARS;true;;;;;;false;;false
Sueldo Enero;2233828.27;1562.12;1489.91;income;2025-01-05;Sueldo;;;Banco ARS;bank;ARS;true;;;;;;false;;false
Transferencia a reservas;402512.52;281.48;268.47;transfer;2025-01-10;Transf. a ahorros;;;Banco ARS;bank;ARS;true;;;;;;true;salida;false

Tambien se aceptan formatos del sheet:
Concepto;Rubro;Monto ARS;Monto USD;Tipo;Fecha
VISA Santander;Tarjetas de Cre...;1000000;;1 - Gasto;2025-12-15
Sueldo;Trabajo;2700000;;2 - Sueldo;2025-12-01`

export const TEMPLATE_LIBRETITA_CSV = `Concepto;Rubro;Observaciones;Monto ARS;Monto USD;Tipo
VISA Santander;Tarjetas de Cré...;Pago mensual;$ 1.000.000,00;;1 - Gasto
VISA Brubank;Tarjetas de Cré...;;$ 450.000,00;;1 - Gasto
Alquiler;Casa;;$ 480.000,00;;1 - Gasto
Sueldo;Trabajo;;$ 2.700.000,00;;2 - Sueldo
Aguinaldo Diciembre;Trabajo;;$ 1.250.000,00;;3 - Aguinaldo`
