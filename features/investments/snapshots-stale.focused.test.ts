import { expect, it, vi } from "vitest"
import { snapshotInvestmentValuations } from "./snapshots"

const m = vi.hoisted(() => ({ rpc: vi.fn(), derive: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: async () => ({ role: "admin" }) }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: async () => "UTC" }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ rpc: m.rpc, from: () => ({ upsert: async () => ({ error: null }) }) }) }))
vi.mock("@/lib/utils", () => ({ logServerError: vi.fn() }))
vi.mock("./read-model", () => ({ deriveHouseholdInvestmentData: m.derive }))

it("captures a token before deriving and fails closed if the write detects a stale candidate", async () => {
  const order: string[] = []
  m.rpc.mockImplementation(async (name: string) => {
    order.push(name)
    return name === "investment_valuation_token" ? { data: { revision: "1", date: "2026-11-07" }, error: null } : { error: { message: "stale" } }
  })
  m.derive.mockImplementation(async () => {
    order.push("derive")
    return { summaries: new Map([["a", { account: { id: "a" }, cash_ars: 1000, cash_usd: 0, value_ars: 0, value_usd: 0, cost_ars: 0, cost_usd: 0, unknown_cost_count: 0, unpriced_asset_count: 0, cash_ars_partial: false, cash_usd_partial: false }]]), rates: { oficial: 1000 } }
  })
  expect(await snapshotInvestmentValuations()).toEqual({ success: false, error: "stale" })
  expect(order).toEqual(["investment_valuation_token", "derive", "write_investment_valuation_snapshots"])
})
