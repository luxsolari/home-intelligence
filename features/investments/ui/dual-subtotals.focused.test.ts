import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { ComponentProps } from "react"

vi.mock("next/navigation", () => ({ useRouter: () => ({}) }))
vi.mock("./operation-request", () => ({ useInvestmentRequest: () => vi.fn() }))
vi.mock("@/features/accounts/actions", () => ({ updateAccount: vi.fn() }))
vi.mock("@/features/investments/actions/portfolio", () => ({ setInvestmentOpeningCash: vi.fn(), getInvestmentOperationHistory: vi.fn(), deleteInvestmentAccount: vi.fn(), setInvestmentAccountActive: vi.fn() }))
vi.mock("@/features/investments/actions/history", () => ({ getInvestmentAccountHistoryPage: vi.fn() }))
vi.mock("@/features/settings/actions", () => ({ setPageSize: vi.fn() }))
vi.mock("@/features/investments/actions/positions", () => ({ deleteDualInvestment: vi.fn(), updateDualInvestment: vi.fn() }))
vi.mock("./asset-ui", () => ({ AssetDetailModal: () => null, AssetsList: () => null, AssetForm: () => null }))
const operationMenu = vi.hoisted(() => vi.fn((props: unknown) => { void props; return null }))
vi.mock("./cash-operations", () => ({ InvestmentOperationsMenu: operationMenu }))
vi.mock("./history-correction-dialog", () => ({ HistoryCorrectionDialog: () => null }))
vi.mock("./operation-preview", () => ({ OperationPreview: () => null, TrackedCryptoSelect: () => null }))
vi.mock("@/features/market/ui/crypto-tracking", () => ({ CryptoTrackingDialog: () => null }))

import { ActivosClient } from "./overview"
import { CarteraDetailClient } from "./cartera-detail-client"

const account = { id: "a", name: "Cartera", type: "investment", is_active: true, impacts_balance: true, color: "red" }
const dual = { id: "1", account_id: "a", direction: "sell_high", strike_price: 25, apy: 5, subscribed_at: "2026-01-01", settlement_date: "2099-01-01", principal_cost_basis_ars: 0, principal_cost_basis_usd: 100, current_value_ars: 0, current_value_usd: 0, source_asset: { name: "Bitcoin", ticker: "BTC", coin_id: "bitcoin" }, price_unavailable: true }
const summary = { account, cash_ars: 0, cash_usd: 50, cost_ars: 0, cost_usd: 100, value_ars: 0, value_usd: 0, locked_ars: 0, locked_usd: 0, locked_cost_ars: 0, locked_cost_usd: 100, asset_count: 1, unpriced_asset_count: 1, realized_proceeds_ars: 0, realized_proceeds_usd: 0, realized_cost_ars: 0, realized_cost_usd: 0 }
const rates = { crypto: 1000, mep: 1000, oficial: 1000 }
const emptyHistory = { success: true, data: { items: [], totalCount: 0, allCount: 0, page: 1, pageSize: 25, assets: [] } }
const common = { accounts: [account], currentUserId: null, isAdmin: false, isViewer: true, canDeleteOwnedAssetsDirectly: false, valuationHistory: [], expenseCategories: [], incomeCategories: [], initialHistory: emptyHistory }

function overview(duals = [dual], sum = summary) {
  const props = { ...common, overview: { accounts: [sum], assets: [], dual_investments: duals, total: sum, asset_count: duals.length, account_count: 1, rates } } as unknown as ComponentProps<typeof ActivosClient>
  return renderToStaticMarkup(createElement(ActivosClient, props))
}
function detail(duals = [dual], sum = summary) {
  const props = { ...common, canDeleteCarteraDirectly: false, transferCategories: [], detail: { summary: sum, cash_by_account: {}, opening_cash: { ars: 0, usd: 0 }, assets: [], closed_assets: [], dual_investments: duals, dual_investments_closed: [], rates } } as unknown as ComponentProps<typeof CarteraDetailClient>
  return renderToStaticMarkup(createElement(CarteraDetailClient, props))
}

describe("cash completeness", () => {
  it("keeps an undated transfer visible in the detail history", () => {
    const history = [
      { id: "t1", kind: "transfer", type: "deposit", date: null, occurred_at: null, amount_ars: 5, amount_usd: 0, description: "Undated transfer", asset_name: null, category_name: null },
      { id: "t2", kind: "transfer", type: "deposit", date: "2026-01-01", occurred_at: null, amount_ars: 1, amount_usd: 0, description: null, asset_name: null, category_name: null },
    ]
    const props = { ...common, canDeleteCarteraDirectly: false, transferCategories: [], initialHistory: { success: true, data: { ...emptyHistory.data, items: history, totalCount: history.length, allCount: history.length } }, detail: { summary, cash_by_account: {}, opening_cash: { ars: 0, usd: 0 }, assets: [], closed_assets: [], dual_investments: [], dual_investments_closed: [], rates } } as unknown as ComponentProps<typeof CarteraDetailClient>
    const html = renderToStaticMarkup(createElement(CarteraDetailClient, props))
    expect(html).toContain("Sin fecha")
  })
  it("does not pass a partial cash amount to operation forms as available", () => {
    operationMenu.mockClear()
    const sum = { ...summary, cash_ars_partial: true, cash_usd_partial: false }
    const props = { ...common, isViewer: false, overview: { accounts: [sum], assets: [], dual_investments: [], total: sum, asset_count: 0, account_count: 1, rates } } as unknown as ComponentProps<typeof ActivosClient>
    renderToStaticMarkup(createElement(ActivosClient, props))
    expect(operationMenu).toHaveBeenCalled()
    expect((operationMenu.mock.calls[0][0] as unknown as { investmentCashByAccount: unknown }).investmentCashByAccount).toEqual({})
  })
  it("does not pass unverified balances from detail to operation forms", () => {
    operationMenu.mockClear()
    const sum = { ...summary, cash_ars_partial: true, cash_usd_partial: false }
    const props = { ...common, isViewer: false, canDeleteCarteraDirectly: false, transferCategories: [], detail: { summary: sum, cash_by_account: { a: { ars: 5, usd: 0 }, other: { ars: 100, usd: 0 } }, opening_cash: { ars: 0, usd: 0 }, assets: [], closed_assets: [], dual_investments: [], dual_investments_closed: [], rates } } as unknown as ComponentProps<typeof CarteraDetailClient>
    renderToStaticMarkup(createElement(CarteraDetailClient, props))
    expect(operationMenu).toHaveBeenCalled()
    expect((operationMenu.mock.calls[0][0] as { investmentCashByAccount: unknown }).investmentCashByAccount).toEqual({})
  })
  it("labels affected cash and totals partial on both portfolio screens", () => {
    const sum = { ...summary, unpriced_asset_count: 0, cash_ars: 40, cash_ars_partial: true, cash_usd_partial: false }
    for (const html of [overview([], sum), detail([], sum)]) {
      expect(html).toContain("Total parcial")
      expect(html).toContain("Efectivo ARS parcial")
      expect(html).toContain("transferencias sin fecha")
      expect(html).not.toContain("100% efectivo")
    }
  })
})

describe("dual investment subtotals", () => {
  it("shows unavailable locked value on overview and account detail when all contracts are unpriced", () => {
    for (const html of [overview(), detail()]) {
      expect(html).toContain("Bloqueado en inversiones duales")
      expect(html).toMatch(/Bloqueado en inversiones duales<\/p><p[^>]*>Sin cotización/)
      expect(html).not.toContain("100% efectivo")
    }
    expect(overview()).toMatch(/Bloqueado en inv\. duales<\/span><span[^>]*>Sin cotización/)
  })
  it("labels the overview, account card and detail locked subtotals partial when only some contracts are priced", () => {
    const priced = { ...dual, id: "2", price_unavailable: false, current_value_usd: 75 }
    const sum = { ...summary, value_usd: 75, locked_usd: 75 }
    const html = overview([dual, priced], sum)
    expect(html).toContain("Bloqueado parcial en inversiones duales")
    expect(html).toContain("Bloqueado parcial en inv. duales")
    expect(detail([dual, priced], sum)).toContain("Bloqueado parcial en inversiones duales")
    expect(html).toContain("US$75,00")
    expect(html).not.toContain("40% efectivo")
  })
  it("keeps a genuine priced zero while marking a mixed subtotal partial", () => {
    const zero = { ...dual, id: "2", price_unavailable: false }
    for (const html of [overview([dual, zero]), detail([dual, zero])]) {
      expect(html).toMatch(/Bloqueado parcial en inversiones duales<\/p><p[^>]*>US\$0,00/)
    }
  })
  it("does not label priced duals partial because an unrelated asset is unpriced", () => {
    const priced = { ...dual, price_unavailable: false, current_value_usd: 75 }
    const sum = { ...summary, value_usd: 75, locked_usd: 75 }
    for (const html of [overview([priced], sum), detail([priced], sum)]) {
      expect(html).toMatch(/Bloqueado en inversiones duales<\/p><p[^>]*>US\$75,00/)
      expect(html).not.toContain("Bloqueado parcial")
    }
  })
})
