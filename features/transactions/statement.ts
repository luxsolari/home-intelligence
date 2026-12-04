import { PDFDocument, StandardFonts, rgb } from "pdf-lib"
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
      "ars", "usd_oficial", "usd_cripto", "variacion_nativa", "saldo_nativo", "advertencia"],
    [
      [statement.account.name, statement.account.currency, statement.period.from, statement.period.to, "", "saldo_inicial", "", "", "", "",
        "", "", "", "", balance(statement.opening), statement.warning ? "Saldo no disponible: historial incompleto o importe sin reconciliar" : ""],
      ...statement.rows.map((row) => [statement.account.name, statement.account.currency, statement.period.from, statement.period.to,
        row.transaction_date, row.transaction_type, row.direction, row.description, name(row.category), otherAccount(row, statement.account.id),
        row.amount_ars, row.amount_usd_oficial, row.amount_usd_crypto, row.delta, balance(row.balance), ""]),
      [statement.account.name, statement.account.currency, statement.period.from, statement.period.to, "", "saldo_final", "", "", "", "",
        "", "", "", "", balance(statement.closing), ""],
    ],
  )
}

export async function statementPdf(statement: AccountStatement): Promise<Uint8Array> {
  const document = await PDFDocument.create()
  const font = await document.embedFont(StandardFonts.Helvetica)
  const bold = await document.embedFont(StandardFonts.HelveticaBold)
  const width = 595
  let page = document.addPage([width, 842])
  let y = 800
  const draw = (text: string, x: number, size = 9, strong = false) => {
    page.drawText(text, { x, y, size, font: strong ? bold : font, color: rgb(0.12, 0.16, 0.2) })
  }
  const safe = (text: string, maxWidth: number) => {
    const clean = text.replace(/[\r\n\t]/g, " ").replace(/[^\x20-\x7e\u00a0-\u00ff]/g, "?")
    let output = clean
    while (output && font.widthOfTextAtSize(output, 9) > maxWidth) output = output.slice(0, -1)
    return output.length < clean.length ? `${output.slice(0, -3)}...` : output
  }
  const textReplaced = [statement.account.name, ...statement.rows.flatMap((row) => [
    row.description ?? "", name(row.category), otherAccount(row, statement.account.id),
  ])].some((text) => /[^\x20-\x7e\u00a0-\u00ff\r\n\t]/u.test(text))
  const heading = () => {
    draw("Estado de transacciones", 36, 17, true)
    y -= 25
    draw(safe(`${statement.account.name} (${statement.account.currency}) · ${statement.period.from} al ${statement.period.to} · ${statement.rows.length} movimientos`, 520), 36)
    y -= 28
    draw(`Saldo inicial: ${balance(statement.opening)} ${statement.account.currency}`, 36, 9, true)
    y -= 16
    if (statement.warning) { draw("Saldo no disponible: historial incompleto o importe sin reconciliar.", 36, 8); y -= 16 }
    if (textReplaced) { draw("Algunos caracteres se reemplazaron. El CSV conserva el texto completo.", 36, 8); y -= 16 }
    draw("Fecha", 36, 9, true); draw("Dirección", 105, 9, true); draw("Descripción / categoría / cuenta", 170, 9, true)
    draw("Variación / saldo", 430, 8, true)
    y -= 18
  }
  heading()
  for (const row of statement.rows) {
    if (y < 75) {
      page = document.addPage([width, 842])
      y = 800
      heading()
    }
    draw(row.transaction_date, 36)
    draw(row.direction, 105)
    draw(safe(row.description ?? "", 250), 170)
    y -= 12
    draw(safe(`${row.transaction_type} · ${name(row.category)} · ${otherAccount(row, statement.account.id)}`, 250), 170, 8)
    draw(safe(`${row.delta} / ${balance(row.balance)}`, 130), 430, 8)
    y -= 11
    draw(safe(`ARS ${row.amount_ars ?? 0}  /  USD Oficial ${row.amount_usd_oficial ?? 0}  /  USD Cripto ${row.amount_usd_crypto ?? 0}`, 500), 170, 8)
    y -= 19
  }
  if (!statement.rows.length) { draw("No hay transacciones en este período.", 36); y -= 18 }
  if (y < 60) { page = document.addPage([width, 842]); y = 800 }
  draw(`Saldo final: ${balance(statement.closing)} ${statement.account.currency}`, 36, 9, true)
  return document.save()
}
