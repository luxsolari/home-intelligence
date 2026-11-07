import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }))
import { MonthlyBalanceTable } from "./ui"

const zero = { ars: 0, usd_oficial: 0, usd_crypto: 0 }
const months = [{ month: "2026-01", categoryTotals: {}, totals: { income: { ...zero, ars: 500 }, expenses: zero, transfers: zero, deductingTransfers: zero } }]

describe("monthly reference-date closings", () => {
  it("shows a directly calculated partial closing instead of summing raw activity", () => {
    const html = renderToStaticMarkup(createElement(MonthlyBalanceTable, { months, categories: [], year: 2026, carryInBalance: zero, monthlyClosings: { "2026-01": { balance: { ...zero, ars: 70 }, partial: { ars: true, usd_oficial: false, usd_crypto: true }, future: false } } }))
    expect(html).toContain("Parcial")
    expect(html).toContain("70,00")
  })
  it("does not present a future month-end as a completed closing", () => {
    const html = renderToStaticMarkup(createElement(MonthlyBalanceTable, { months, categories: [], year: 2026, monthlyClosings: { "2026-01": { balance: { ...zero, ars: 70 }, partial: { ars: false, usd_oficial: false, usd_crypto: true }, future: true } } }))
    expect(html).toContain("No disponible")
  })
  it("does not invent a running balance if direct closings are absent", () => {
    const html = renderToStaticMarkup(createElement(MonthlyBalanceTable, { months, categories: [], year: 2026, carryInBalance: zero }))
    expect(html).toContain("No disponible")
  })
})
