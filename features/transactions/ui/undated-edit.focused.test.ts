import { describe, expect, it, vi } from "vitest"
import { createElement, Fragment } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { ComponentProps, ReactNode } from "react"

vi.mock("@/components/providers/preferences", () => ({ useTimezone: () => "America/Argentina/Buenos_Aires", useTimeFormat: () => "24h" }))
vi.mock("@/features/transactions/actions", () => ({ createTransaction: vi.fn(), updateTransaction: vi.fn() }))
vi.mock("@/features/accounts/actions", () => ({ getAccountsWithBalances: vi.fn() }))
vi.mock("@/features/investments/actions/portfolio", () => ({ getInvestmentOverview: vi.fn() }))
vi.mock("@/components/ui/dialog", () => {
  const wrapper = ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children)
  return { Dialog: wrapper, DialogContent: wrapper, DialogDescription: wrapper, DialogFooter: wrapper, DialogHeader: wrapper, DialogTitle: wrapper }
})
vi.mock("@/components/ui/selections", () => {
  const wrapper = ({ children }: { children?: ReactNode }) => createElement(Fragment, null, children)
  return { Select: wrapper, SelectContent: wrapper, SelectItem: wrapper, SelectTrigger: wrapper, SelectValue: wrapper }
})
import { TransactionForm } from "./transaction-form"
import { TransactionDetailsModal } from "./transaction-details-modal"

const transaction = { id: "1", description: "Compra", transaction_date: null, transaction_occurred_at: "2026-09-09T18:00:00Z", transaction_type: "expense", month: null, year: null, amount_ars: 10, amount_usd_oficial: 0, amount_usd_crypto: 0, category: null, creator: null, updater: null, created_at: "2026-10-10T00:00:00Z", updated_at: "2026-10-10T00:00:00Z" }

describe("undated transaction editing", () => {
  it("requires the date to be entered manually rather than defaulting to today", () => {
    const html = renderToStaticMarkup(createElement(TransactionForm, { open: true, onOpenChange: vi.fn(), categories: [], transaction: transaction as unknown as ComponentProps<typeof TransactionForm>["transaction"] }))
    const input = html.match(/<input[^>]*name="transaction_date"[^>]*\/>/)?.[0] ?? ""
    expect(input).toContain('required=""')
    expect(input).toContain('value=""')
  })

  it("shows the transaction as undated in details even when a timestamp exists", () => {
    const html = renderToStaticMarkup(createElement(TransactionDetailsModal, { open: true, onOpenChange: vi.fn(), transaction: transaction as unknown as ComponentProps<typeof TransactionDetailsModal>["transaction"] }))
    expect(html).toContain("Sin fecha")
    expect(html).not.toContain("09 sep")
  })
})
