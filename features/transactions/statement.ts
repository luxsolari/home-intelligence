import { readFile } from "node:fs/promises"
import { join } from "node:path"
import fontkit from "@pdf-lib/fontkit"
import { PDFDocument, rgb } from "pdf-lib"
import { toCsv } from "@/lib/csv"
import type { StatementPeriod } from "./statement-period"

export type StatementRow = {
  id: string
  transaction_date: string
  description: string | null
  transaction_type: string
  account_id: string | null
  destination_account_id: string | null
  amount_ars: number | null
  amount_usd_oficial: number | null
  amount_usd_crypto: number | null
  category: { name: string } | { name: string }[] | null
  account: { name: string } | { name: string }[] | null
  destination_account: { name: string } | { name: string }[] | null
}

export type StatementMovement = StatementRow & { direction: "entrada" | "salida" | "sin cambio"; delta: number; balance: number | null }
export type AccountStatement = {
  account: { id: string; name: string; currency: "ARS" | "USD"; initial_balance_date: string; initial_balance: number }
  period: StatementPeriod
  opening: number | null
  closing: number | null
  rows: StatementMovement[]
  warning: boolean
}

function name(value: { name: string } | { name: string }[] | null): string {
  return (Array.isArray(value) ? value[0] : value)?.name ?? ""
}

function otherAccount(row: StatementMovement, selectedId: string): string {
  return name(row.account_id === selectedId ? row.destination_account : row.account)
}

function transactionTypeLabel(type: string): string {
  switch (type) {
    case "income": return "Ingreso"
    case "expense": return "Gasto"
    case "transfer": return "Transferencia"
    default: return type
  }
}

export function buildStatement(
  account: AccountStatement["account"],
  period: StatementPeriod,
  rows: StatementRow[],
  opening: number | null,
  closing: number | null,
): AccountStatement {
  // The account ledger uses USD Oficial as the native amount for USD accounts.
  let running = opening
  const movements = rows.map((row): StatementMovement => {
    const origin = row.account_id === account.id
    const destination = row.destination_account_id === account.id
      && (row.transaction_type === "transfer" || row.transaction_type === "expense")
    const amount = Number(account.currency === "USD" ? row.amount_usd_oficial ?? 0 : row.amount_ars ?? 0)
    const delta = ((origin ? row.transaction_type === "income" ? 1 : -1 : 0) + (destination ? 1 : 0)) * amount
    if (running !== null) running = Math.round((running + delta) * 100) / 100
    const direction = origin && destination ? "sin cambio"
      : delta === 0 ? (destination || row.transaction_type === "income" ? "entrada" : "salida")
      : delta > 0 ? "entrada" : "salida"
    return { ...row, direction, delta, balance: running }
  })
  // Unknown days or unaccounted movements must not produce a plausible but wrong balance.
  const reliable = opening !== null && closing !== null && running !== null
    && Math.abs(running - closing) < 0.005
    && rows.every((row) => row.transaction_date >= account.initial_balance_date)
  if (!reliable) {
    for (const row of movements) row.balance = null
  }
  return { account, period, opening: reliable ? opening : null, closing: reliable ? closing : null, rows: movements, warning: !reliable }
}

function balance(value: number | null): string | number {
  return value === null ? "No disponible" : value
}

export function statementCsv(statement: AccountStatement): string {
  return toCsv(
    ["cuenta", "moneda", "desde", "hasta", "fecha", "tipo", "direccion", "descripcion", "categoria", "otra_cuenta",
      "ars", "usd_oficial", "usd_cripto", `variacion_nativa_${statement.account.currency.toLowerCase()}`,
      `saldo_nativo_${statement.account.currency.toLowerCase()}`, "advertencia"],
    [
      [statement.account.name, statement.account.currency, statement.period.from, statement.period.to, "", "Saldo inicial", "", "", "", "",
        "", "", "", "", balance(statement.opening), statement.warning ? "Saldo no disponible: historial incompleto o importe sin reconciliar" : ""],
      ...statement.rows.map((row) => [statement.account.name, statement.account.currency, statement.period.from, statement.period.to,
        row.transaction_date, transactionTypeLabel(row.transaction_type), row.direction, row.description, name(row.category), otherAccount(row, statement.account.id),
        row.amount_ars, row.amount_usd_oficial, row.amount_usd_crypto, row.delta, balance(row.balance), ""]),
      [statement.account.name, statement.account.currency, statement.period.from, statement.period.to, "", "Saldo final", "", "", "", "",
        "", "", "", "", balance(statement.closing), ""],
    ],
  )
}

export async function statementPdf(statement: AccountStatement): Promise<Uint8Array> {
  const document = await PDFDocument.create()
  document.registerFontkit(fontkit)
  const asset = (directory: string, file: string) => readFile(join(process.cwd(), "public", directory, file))
  const [regularBytes, boldBytes, monoBytes, monoBoldBytes, lockupBytes] = await Promise.all([
    asset("fonts", "SpaceGrotesk-Regular.ttf"),
    asset("fonts", "SpaceGrotesk-Bold.ttf"),
    asset("fonts", "SpaceMono-Regular.ttf"),
    asset("fonts", "SpaceMono-Bold.ttf"),
    asset("brand", "lockup-master-light-4096.png"),
  ])
  const [font, bold, mono, monoBold] = await Promise.all([
    document.embedFont(regularBytes, { subset: true }), document.embedFont(boldBytes, { subset: true }),
    document.embedFont(monoBytes, { subset: true }), document.embedFont(monoBoldBytes, { subset: true }),
  ])
  const lockup = await document.embedPng(lockupBytes)
  const glyphs = new Set(font.getCharacterSet())
  const width = 595
  // Print-safe approximations of the light Tri-Swiss palette.
  const ink = rgb(0, 0, 0)
  const muted = rgb(74 / 255, 72 / 255, 56 / 255)
  const red = rgb(211 / 255, 40 / 255, 27 / 255)
  const cream = rgb(245 / 255, 239 / 255, 224 / 255)
  const paper = rgb(250 / 255, 246 / 255, 236 / 255)
  const rule = rgb(195 / 255, 188 / 255, 171 / 255)
  const right = 559
  const changeRight = 455
  let page = document.addPage([width, 842])
  let y = 0
  const amount = (value: number | null) => value === null ? "No disponible"
    : new Intl.NumberFormat("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
  const draw = (text: string, x: number, baseline: number, size = 9, strong = false, color = ink, fixed = false) => {
    page.drawText(text, { x, y: baseline, size, font: fixed ? strong ? monoBold : mono : strong ? bold : font, color })
  }
  const drawRight = (text: string, edge: number, baseline: number, size = 9, strong = false, color = ink, fixed = false) => {
    const face = fixed ? strong ? monoBold : mono : strong ? bold : font
    draw(text, edge - face.widthOfTextAtSize(text, size), baseline, size, strong, color, fixed)
  }
  const printable = (text: string) => Array.from(text.replace(/[\r\n\t]/g, " "),
    (character) => glyphs.has(character.codePointAt(0)!) ? character : "?").join("")
  const safe = (text: string, maxWidth: number, size = 9) => {
    const clean = printable(text)
    if (font.widthOfTextAtSize(clean, size) <= maxWidth) return clean
    let output = clean
    while (output && font.widthOfTextAtSize(`${output}...`, size) > maxWidth) output = output.slice(0, -1)
    return `${output}...`
  }
  const textReplaced = [statement.account.name, ...statement.rows.flatMap((row) => [
    row.description ?? "", name(row.category), otherAccount(row, statement.account.id),
  ])].some((text) => printable(text) !== text.replace(/[\r\n\t]/g, " "))
  const mark = () => {
    page.drawImage(lockup, { x: 36, y: 748, width: 169.55, height: 48 })
    draw("02 - MOVIMIENTOS", 226, 765, 8, false, muted, true)
    page.drawLine({ start: { x: 36, y: 739 }, end: { x: right, y: 739 }, thickness: 2, color: ink })
    page.drawRectangle({ x: 36, y: 736, width: 43, height: 3, color: red })
  }
  const heading = () => {
    mark()
    draw("Estado de transacciones", 36, 711, 16, true)
    draw(safe(statement.account.name, 440, 11), 36, 690, 11, true)
    draw(`${statement.period.from} al ${statement.period.to}  ·  ${statement.rows.length} movimientos`, 36, 672, 9, false, muted)
    page.drawRectangle({ x: 36, y: 608, width: 523, height: 51, color: paper })
    page.drawRectangle({ x: 36, y: 608, width: 523, height: 51, borderColor: rule, borderWidth: 0.7 })
    draw(`SALDO INICIAL · ${statement.account.currency}`, 48, 640, 8, true, muted, true)
    draw(amount(statement.opening), 48, 620, 12, true, ink, true)
    draw(`SALDO FINAL · ${statement.account.currency}`, 308, 640, 8, true, muted, true)
    draw(amount(statement.closing), 308, 620, 12, true, ink, true)
    y = 590
    if (statement.warning) {
      draw("Saldo no disponible: historial incompleto o importe sin reconciliar.", 36, y, 8, false, muted)
      y -= 16
    }
    if (textReplaced) {
      draw("Algunos caracteres se reemplazaron. El CSV conserva el texto completo.", 36, y, 8, false, muted)
      y -= 16
    }
    draw("Fecha / dirección", 44, y - 9, 8, true, ink, true)
    draw("Movimiento / importes", 159, y - 9, 8, true, ink, true)
    drawRight(`Variación (${statement.account.currency})`, changeRight, y - 9, 8, true, ink, true)
    drawRight(`Saldo (${statement.account.currency})`, right - 8, y - 9, 8, true, ink, true)
    page.drawLine({ start: { x: 36, y: y - 20 }, end: { x: right, y: y - 20 }, thickness: 2, color: ink })
    y -= 32
  }
  heading()
  for (const row of statement.rows) {
    if (y < 100) {
      page = document.addPage([width, 842])
      heading()
    }
    draw(row.transaction_date, 44, y - 10, 9, true, ink, true)
    draw(row.direction, 44, y - 28, 8, false, muted)
    draw(safe(row.description ?? "", 196), 159, y - 10, 9, true)
    const label = transactionTypeLabel(row.transaction_type)
    const badgeColor = row.transaction_type === "income" ? ink : row.transaction_type === "expense" ? red : muted
    const badgeWidth = monoBold.widthOfTextAtSize(label, 8) + 12
    page.drawRectangle({ x: 159, y: y - 32, width: badgeWidth, height: 15, color: badgeColor })
    draw(label, 165, y - 28, 8, true, cream, true)
    const context = [name(row.category), otherAccount(row, statement.account.id)].filter(Boolean).join(" · ")
    if (context) draw(safe(context, 196 - badgeWidth - 7, 8), 159 + badgeWidth + 7, y - 28, 8, false, muted)
    draw(safe(`ARS ${amount(row.amount_ars)} · USD Oficial ${amount(row.amount_usd_oficial)} · USD Cripto ${amount(row.amount_usd_crypto)}`,
      196, 7), 159, y - 43, 7, false, muted)
    drawRight(`${row.delta > 0 ? "+" : ""}${amount(row.delta)}`, changeRight, y - 16, 9, true,
      row.delta < 0 ? red : row.delta > 0 ? ink : muted, true)
    drawRight(amount(row.balance), right - 8, y - 16, row.balance === null ? 7 : 9, true, ink, true)
    page.drawLine({ start: { x: 36, y: y - 52 }, end: { x: right, y: y - 52 }, thickness: 0.6, color: rule })
    y -= 59
  }
  if (!statement.rows.length) draw("No hay transacciones en este período.", 44, y - 18)
  document.getPages().forEach((sheet, index) => {
    sheet.drawLine({ start: { x: 36, y: 46 }, end: { x: right, y: 46 }, thickness: 0.6, color: rule })
    sheet.drawText("ESTADO DE TRANSACCIONES", { x: 36, y: 31, size: 7, font: mono, color: muted })
    const pageNumber = `${index + 1} / ${document.getPageCount()}`
    sheet.drawText(pageNumber, { x: right - mono.widthOfTextAtSize(pageNumber, 7), y: 31, size: 7, font: mono, color: muted })
  })
  return document.save()
}
