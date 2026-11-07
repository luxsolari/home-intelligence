import { describe, expect, it, vi } from "vitest"
import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import type { ComponentProps } from "react"

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), useSearchParams: () => new URLSearchParams() }))
vi.mock("@/components/providers/preferences", () => ({ useTimezone: () => "America/Argentina/Buenos_Aires", useTimeFormat: () => "24h" }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires" }))
vi.mock("@/features/transactions/actions", () => ({ deleteMultipleTransactions: vi.fn(), deleteTransaction: vi.fn() }))
vi.mock("@/features/transactions/ui/transaction-form", () => ({ TransactionForm: () => null }))
vi.mock("@/features/transactions/ui/transaction-details-modal", () => ({ TransactionDetailsModal: () => null }))

import { TransactionsTable } from "./transactions-list"

describe("undated transaction table", () => {
  it("renders undated rows without inventing a date or showing a daily balance", () => {
    const transactions = [{ id: "1", description: "Compra", transaction_date: null, transaction_occurred_at: "2026-09-09T18:00:00Z", transaction_type: "expense", amount_ars: 10, amount_usd_oficial: 0, amount_usd_crypto: 0, category: null, creator: null, updater: null }] as unknown as ComponentProps<typeof TransactionsTable>["transactions"]
    const html = renderToStaticMarkup(createElement(TransactionsTable, { transactions, categories: [], dayBalances: {} }))
    expect(html).toContain("Sin fecha")
    expect(html).toContain("Compra")
    expect(html).not.toContain("09 sep")
    expect(html).not.toContain("Saldo del día")
  })
})
