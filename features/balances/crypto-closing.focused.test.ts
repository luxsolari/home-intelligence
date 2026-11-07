import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"

vi.mock("react", async (load) => {
  const actual = await load<typeof import("react")>()
  return { ...actual, useState: (initial: unknown) => initial === "ars" ? ["usd_crypto", () => {}] : actual.useState(initial) }
})
vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }))
import { MonthlyBalanceTable } from "./ui"

const zero = { ars: 0, usd_oficial: 0, usd_crypto: 0 }
const months = [{ month: "2026-01", categoryTotals: {}, totals: { income: zero, expenses: zero, transfers: zero, deductingTransfers: zero } }]

describe("crypto reporting closing", () => {
  it("shows the recorded partial subtotal, not an unavailable label", () => {
    const html = renderToStaticMarkup(createElement(MonthlyBalanceTable, { months, categories: [], year: 2026, monthlyClosings: { "2026-01": { balance: { ...zero, usd_crypto: 2 }, partial: { ars: false, usd_oficial: false, usd_crypto: true }, future: false } } }))
    expect(html).toContain("Parcial: $2.00")
    expect(html).not.toContain("No disponible")
  })
})
