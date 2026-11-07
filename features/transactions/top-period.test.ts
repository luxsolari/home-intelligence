/* eslint-disable @typescript-eslint/no-explicit-any -- Lightweight Supabase chain test double. */
import { beforeEach, describe, expect, it, vi } from "vitest"

const state = vi.hoisted(() => ({ rows: [] as any[], error: null as any, scope: "all" }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: async () => state.scope, getGlobalSetting: async () => null }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: async () => ({ id: "mine" }) }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: () => {
  let rows = [...state.rows]
  const q: any = {
    select: () => q, eq: (key: string, val: unknown) => { rows = rows.filter(r => r[key] === val); return q },
    or: () => q, not: (key: string) => { rows = rows.filter(r => r[key] != null); return q },
    gte: (key: string, val: string) => { rows = rows.filter(r => r[key] != null && r[key] >= val); return q },
    lt: (key: string, val: string) => { rows = rows.filter(r => r[key] != null && r[key] < val); return q },
    lte: (key: string, val: string) => { rows = rows.filter(r => r[key] != null && r[key] <= val); return q },
    order: (key: string) => { if (key === 'amount_ars') rows.sort((a,b) => b.amount_ars-a.amount_ars); return q },
    limit: (n: number) => { rows = rows.slice(0,n); return q },
    then: (resolve: (x: unknown) => void) => resolve({ data: rows, error: state.error }),
  }; return q
} }) }))
import { getTopTransactionsByAmount } from "./queries"

beforeEach(() => { state.error = null; state.scope = "all"; state.rows = [
  { id: "actual", transaction_date: "2026-02-28", month: 1, year: 2025, amount_ars: 40, is_projected: false, is_account_opening_balance: false },
  { id: "stale", transaction_date: "2026-01-31", month: 2, year: 2026, amount_ars: 50, is_projected: false, is_account_opening_balance: false },
  { id: "null", transaction_date: null, month: 2, year: 2026, amount_ars: 60, is_projected: false, is_account_opening_balance: false },
] })
describe("top transactions period", () => {
  it("uses actual transaction dates, excluding undated rows despite stale month columns", async () => {
    expect((await getTopTransactionsByAmount({ month: 2, year: 2026 })).map(t => t.id)).toEqual(["actual"])
  })
  it("preserves historical undated rows and limit", async () => {
    expect((await getTopTransactionsByAmount({ limit: 2 })).map(t => t.id)).toEqual(["null", "stale"])
  })
  it("propagates database errors", async () => {
    state.error = new Error("db unavailable")
    await expect(getTopTransactionsByAmount({ month: 2, year: 2026 })).rejects.toThrow("db unavailable")
  })
  it.each([{month: 13, year: 2026}, {month: 2}, {year: 2026}, {month: 0, year: 2026}])("rejects invalid periods %o", async (period) => {
    await expect(getTopTransactionsByAmount(period)).rejects.toThrow()
  })
})
