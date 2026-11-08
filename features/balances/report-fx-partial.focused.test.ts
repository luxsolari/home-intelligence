import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"
import { AnnualBalanceTable, MonthlyBalanceTable } from "./ui"

const money = { ars: 0, usd_oficial: 0, usd_crypto: 0 }
const partial = { ars: true, usd_oficial: false, usd_crypto: false }
const category = { id: "transfer", name: "Transferencia", type: "transfer" } as never
const totals = { income: money, expenses: money, transfers: money, deductingTransfers: money }

describe("report FX completeness", () => {
  it("marks annual category, totals and derived balance partial", () => {
    const year = { year: 2026, totals: { ...totals, balance: money }, categoryTotals: { transfer: money }, partial, categoryPartial: { transfer: partial }, balanceUsedPercent: 0 }
    const html = renderToStaticMarkup(createElement(AnnualBalanceTable, { years: [year], categories: [category] }))
    expect((html.match(/Parcial/g) || []).length).toBeGreaterThanOrEqual(4)
    expect(html).not.toContain("0.00%")
  })
  it("marks monthly category, yearly subtotal and balance partial", () => {
    const month = { month: "2026-01", totals, categoryTotals: { transfer: money }, partial, categoryPartial: { transfer: partial } }
    const html = renderToStaticMarkup(createElement(MonthlyBalanceTable, { months: [month], categories: [category], year: 2026 }))
    expect((html.match(/Parcial/g) || []).length).toBeGreaterThanOrEqual(4)
  })
})
