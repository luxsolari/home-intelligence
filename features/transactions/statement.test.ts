import { describe, expect, it } from "vitest"
import { PDFDocument } from "pdf-lib"
import { previousStatementDate, resolveStatementPeriod } from "./statement-period"
import { buildStatement, statementCsv, statementPdf, type StatementRow } from "./statement"

describe("statement calendar periods", () => {
  it("uses completed calendar periods across year and leap boundaries", () => {
    const now = new Date("2026-01-01T02:00:00Z")
    const zone = "America/Argentina/Buenos_Aires"
    expect(resolveStatementPeriod({ preset: "last-month" }, now, zone)).toEqual({ from: "2025-11-01", to: "2025-11-30" })
    expect(resolveStatementPeriod({ preset: "last-quarter" }, now, zone)).toEqual({ from: "2025-07-01", to: "2025-09-30" })
    expect(resolveStatementPeriod({ preset: "last-year" }, now, zone)).toEqual({ from: "2024-01-01", to: "2024-12-31" })
    expect(resolveStatementPeriod({ preset: "last-month" }, new Date("2024-03-08T12:00:00Z"), zone))
      .toEqual({ from: "2024-02-01", to: "2024-02-29" })
  })
  it("rejects invalid, inverted, mixed and unknown input", () => {
    const now = new Date()
    const zone = "UTC"
    for (const input of [
      { from: "2026-02-30", to: "2026-03-01" }, { from: "2026-03-02", to: "2026-03-01" },
      { preset: "last-month", from: "2026-01-01" }, { preset: "unknown" }, {},
    ]) expect(resolveStatementPeriod(input, now, zone)).toBeNull()
  })
  it("gets the day before an inclusive start without parsing DateOnly as an instant", () => {
    expect(previousStatementDate("2024-03-01")).toBe("2024-02-29")
    expect(previousStatementDate("2026-01-01")).toBe("2025-12-31")
  })
})

describe("statement formats", () => {
  const account = { id: "account-1", name: "Banco", currency: "ARS" as const, initial_balance: 1000, initial_balance_date: "2026-01-01" }
  const period = { from: "2026-11-01", to: "2026-11-30" }
  const rows: StatementRow[] = [{
    id: "row-1", account_id: "account-1", destination_account_id: null,
    transaction_date: "2026-11-12", transaction_type: "expense", description: "=1+1",
    amount_ars: 250.5, amount_usd_oficial: 0, amount_usd_crypto: 1.2,
    category: { name: "Almacén" }, account: { name: "Banco" }, destination_account: null,
  }]
  it("keeps three currency amounts distinct and neutralizes CSV formula text", () => {
    const csv = statementCsv(buildStatement(account, period, rows, 300, 49.5))
    expect(csv).toContain("\"'=1+1\"")
    expect(csv).toContain('"250.5";"0";"1.2";"-250.5";"49.5"')
  })
  it("generates parseable PDF pages, including an empty statement", async () => {
    for (const data of [[], rows, Array.from({ length: 100 }, () => rows[0])]) {
      const bytes = await statementPdf(buildStatement(account, period, data, 300, 300 - 250.5 * data.length))
      expect(new TextDecoder().decode(bytes.slice(0, 8))).toContain("%PDF-")
      expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThanOrEqual(data.length > 50 ? 2 : 1)
    }
  })
  it("credits destination transfer and card payment, debits origin, and uses only native USD for balances", () => {
    const usd = { ...account, currency: "USD" as const }
    const transfer = { ...rows[0], account_id: "other", destination_account_id: account.id, transaction_type: "transfer", amount_usd_oficial: 20 }
    const payment = { ...transfer, transaction_type: "expense", amount_usd_oficial: 5 }
    const debit = { ...transfer, account_id: account.id, destination_account_id: null, amount_usd_oficial: 3 }
    const statement = buildStatement(usd, period, [transfer, payment, debit], 10, 32)
    expect(statement.rows.map((row) => [row.direction, row.delta, row.balance]))
      .toEqual([["entrada", 20, 30], ["entrada", 5, 35], ["salida", -3, 32]])
    const csv = statementCsv(buildStatement(usd, period, [{ ...transfer, account: { name: "Otra cuenta" } }], 10, 30))
    expect(csv).toContain('"Otra cuenta"')
  })
  it("labels a negative recorded amount by its actual account balance direction", () => {
    const reversal = { ...rows[0], amount_ars: -12 }
    const statement = buildStatement(account, period, [reversal], 30, 42)
    expect(statement.rows[0]).toMatchObject({ direction: "entrada", delta: 12, balance: 42 })
  })
  it("nets both ledger legs when an account is its own transfer destination", () => {
    const self = { ...rows[0], transaction_type: "transfer", destination_account_id: account.id, amount_ars: 20 }
    const statement = buildStatement(account, period, [self], 30, 30)
    expect(statement.rows[0]).toMatchObject({ direction: "sin cambio", delta: 0, balance: 30 })
    expect(statement.warning).toBe(false)
  })
  it("never presents a running balance if history is unknown or changed between reads", () => {
    const statement = buildStatement(account, period, rows, 300, 70)
    expect(statement.warning).toBe(true)
    expect([statement.opening, statement.rows[0].balance, statement.closing]).toEqual([null, null, null])
  })
})
