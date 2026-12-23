import React from "react"
import { describe, expect, it, vi } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"

const state = vi.hoisted(() => ({ calls: [] as string[], rows: [] as Record<string, string | null>[], scope: "mine", profile: { id: "user-1" } as {id: string} | null }))
vi.mock("@/components/layout/navigation", () => ({ Header: () => null }))
vi.mock("@/features/transactions/ui/transactions-list", () => ({ TransactionsTable: ({transactions}: {transactions: {description: string}[]}) => React.createElement("div", null, transactions.map(t => React.createElement("span", {key:t.description}, t.description))), TransactionsFilters: () => null }))
vi.mock("@/features/transactions/ui/transaction-form-button", () => ({ TransactionFormButton: () => null }))
vi.mock("@/features/transactions/queries", () => ({ getTransactionsPage: async () => ({ transactions: [], totalCount: 0, page: 1, pageSize: 25 }), getLargeAmountThreshold: async () => 1 }))
vi.mock("@/features/transactions/categories", () => ({ getCategories: async () => [] }))
vi.mock("@/features/people/profiles", () => ({ getAllProfiles: async () => [], getCurrentProfile: async () => state.profile }))
vi.mock("@/features/accounts/actions", () => ({ getAccounts: async () => ({data: []}), getDayEndBalances: async () => ({success:true, balances:{}}) }))
vi.mock("@/features/market/actions", () => ({ getLatestExchangeRates: async () => ({data: []}) }))
vi.mock("@/features/settings/actions", () => ({
  getDataScope: async () => state.scope,
  getHouseholdTimezone: async () => "UTC",
  getPageSize: async () => 25,
  setPageSize: async () => ({ success: true }),
}))
vi.mock("@/features/transactions/partial-badges", () => ({ loadPartialBadges: async () => ({success:true,badges:{}}), loadPeriodBadges: async () => ({success:true,badges:{}}) }))
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: () => { const filters: Record<string,string> = {}; const query = { select: () => query, eq: (key: string, value: string) => { filters[key] = value; state.calls.push(`${key}:${value}`); return query }, maybeSingle: async () => ({ data: state.rows.find(r => Object.entries(filters).every(([k,v]) => r[k] === v)) ?? null, error: null }) }; return query } }) }))
import Page from "@/app/(dashboard)/transacciones/page"

const id = "12345678-1234-1234-1234-123456789abc"
describe("transaction focus navigation", () => {
  it("resolves only the exact creator-scoped row independent of list filters", async () => {
    state.calls = []; state.scope = "mine"; state.profile = {id:"user-1"}; state.rows = [{id, created_by:"user-1", description:"Target old transaction", transaction_date:"2020-01-01"}]
    const html = renderToStaticMarkup(await Page({searchParams: Promise.resolve({focus:id, year:"2026", q:"unrelated", after:"invalid"})}))
    expect(html).toContain("Target old transaction")
    expect(state.calls).toContain(`id:${id}`)
    expect(state.calls).toContain("created_by:user-1")
  })
  it("does not reveal another creator, a deleted record, or a malformed id", async () => {
    state.scope = "mine"; state.profile = {id:"user-1"}; state.rows = [{id, created_by:"other", description:"Secret", transaction_date:null}]
    for (const focus of [id, "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa", "invalid", ""]) {
      state.calls = []
      const html = renderToStaticMarkup(await Page({searchParams: Promise.resolve({focus})}))
      expect(html).not.toContain("Secret")
      expect(html).toContain("no está disponible o no tenés acceso")
      if (focus === "invalid" || focus === "") expect(state.calls).toEqual([])
    }
  })
  it("fails closed when the current profile is unavailable", async () => {
    state.scope = "mine"; state.profile = null; state.calls = []; state.rows = [{id, description:"Secret"}]
    const html = renderToStaticMarkup(await Page({searchParams: Promise.resolve({focus:id})}))
    expect(html).not.toContain("Secret")
    expect(state.calls).toEqual([])
  })
  it("does not request a focus lookup when the parameter is absent", async () => {
    state.calls = []; state.scope = "mine"; state.profile = {id:"user-1"}
    const html = renderToStaticMarkup(await Page({searchParams: Promise.resolve({})}))
    expect(html).not.toContain("Movimiento solicitado")
    expect(state.calls).toEqual([])
  })
})
