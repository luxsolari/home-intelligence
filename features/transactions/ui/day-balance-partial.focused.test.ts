import { createElement } from "react"
import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it, vi } from "vitest"
import type { ComponentProps } from "react"

vi.mock("next/navigation", () => ({ useRouter: () => ({}), useSearchParams: () => new URLSearchParams() }))
vi.mock("@/components/providers/preferences", () => ({ useTimezone: () => "America/Argentina/Buenos_Aires", useTimeFormat: () => "24h" }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires" }))
vi.mock("@/features/transactions/actions", () => ({ deleteMultipleTransactions: vi.fn(), deleteTransaction: vi.fn() }))
vi.mock("@/features/transactions/ui/transaction-form", () => ({ TransactionForm: () => null }))
vi.mock("@/features/transactions/ui/transaction-details-modal", () => ({ TransactionDetailsModal: () => null }))
import { TransactionsTable } from "./transactions-list"

describe("daily balance completeness", () => {
  it("labels partial currencies and displays the known zero subtotal", () => {
    const transactions = [{ id: "1", description: "Compra", transaction_date: "2026-09-09", transaction_type: "expense", amount_ars: 10, amount_usd_oficial: 0, amount_usd_crypto: 0, category: null, creator: null, updater: null }] as unknown as ComponentProps<typeof TransactionsTable>["transactions"]
    const html = renderToStaticMarkup(createElement(TransactionsTable, { transactions, categories: [], dayBalances: { "2026-09-09": { ars: 0, usd: 12, partial_ars: true, partial_usd: false, future: false } }, hasArs: true, hasUsd: true }))
    expect(html).toContain("Parcial")
    expect(html).toContain("0,00")
    expect(html).toContain("12,00")
  })
})
