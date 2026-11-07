import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { DualInvestmentView } from "@/lib/types"

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }))
vi.mock("./operation-request", () => ({ useInvestmentRequest: () => vi.fn() }))
vi.mock("@/features/investments/actions/positions", () => ({ deleteDualInvestment: vi.fn(), updateDualInvestment: vi.fn() }))
vi.mock("./operation-preview", () => ({ OperationPreview: () => null, TrackedCryptoSelect: () => null }))

import { DualInvestmentCard } from "./dual-investment"

const dual = {
  id: "dual", account_id: "account", direction: "sell_high", strike_price: 25, apy: 5,
  subscribed_at: "2026-01-01", settlement_date: "2099-01-01", principal_cost_basis_ars: 0,
  principal_cost_basis_usd: 100, current_value_ars: 0, current_value_usd: 0,
  source_asset: { name: "Bitcoin", ticker: "BTC", coin_id: "bitcoin" },
  price_unavailable: true,
} as DualInvestmentView

function renderCard(di: DualInvestmentView, isViewer = true) {
  return renderToStaticMarkup(createElement(DualInvestmentCard, { dualInvestment: di, heldAssets: [], isViewer, canMutate: false, rate: 1000 }))
}

describe("dual investment valuation", () => {
  it.each([true, false])("hides placeholder valuation and P&L for viewer=%s", (isViewer) => {
    const html = renderCard(dual, isViewer)
    expect(html).toContain("Sin cotización")
    expect(html).not.toContain("US$0,00")
    expect(html).not.toContain("P&amp;L no realizada")
    expect(html).not.toContain("-100,0%")
  })
  it("keeps genuinely priced values and estimated P&L visible, including zero", () => {
    const html = renderCard({ ...dual, price_unavailable: false })
    expect(html).toContain("US$0,00")
    expect(html).toContain("P&amp;L no realizada")
    expect(html).not.toContain("Sin cotización")
  })
})
