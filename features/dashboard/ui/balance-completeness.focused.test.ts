import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
vi.mock("@/features/settings/actions", () => ({ upsertSetting: vi.fn() }))
import { TooltipProvider } from "@/components/ui/floating"
import { NetWorthCard, SaldoActualCard } from "./financial-cards"
import { calculateNetWorthUsd } from "@/lib/money-utils"

describe("financial balance completeness", () => {
  it("labels each partial current balance and the partial previous closing", () => {
    const html = renderToStaticMarkup(createElement(TooltipProvider, null, createElement(SaldoActualCard, {
      cumulativeBalance: { balance: { ars: 10, usd_oficial: 20, usd_crypto: 2 }, firstTransactionDate: null, partial: { ars: true, usd_oficial: false, usd_crypto: true }, previousClosingPartial: true },
      prevMonthLabel: "octubre 2026", prevMonthClosingARS: 70,
    })))
    expect(html.match(/Parcial/g)?.length).toBe(3)
    expect(html).not.toContain("No disponible")
    expect(html).toContain("2,00")
    expect(html).toContain("70,00")
  })
  it("labels the known net worth subtotal when an account currency is incomplete", () => {
    const breakdown = calculateNetWorthUsd({ liquid: { ars: 100, usd: 10 }, investments: { ars: 0, usd: 0 }, rate: 100 })
    const html = renderToStaticMarkup(createElement(TooltipProvider, null, createElement(NetWorthCard, { breakdown, liquidPartial: { ars: true, usd: false } })))
    expect(html).toContain("Parcial")
    expect(html).toContain("ARS")
    expect(html).toContain("11,00")
  })
})
