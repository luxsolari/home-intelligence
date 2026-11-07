import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { getAccountValuationHistory, getPortfolioValuationHistory } from "./portfolio"

const mocks = vi.hoisted(() => ({ client: vi.fn(), scope: vi.fn(), timezone: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: mocks.timezone }))
vi.mock("@/features/investments/read-model", () => ({ deriveInvestmentData: vi.fn(), emptyBuckets: vi.fn(), getAccountCash: vi.fn(), getScopeUserId: mocks.scope }))

const id = "21000000-0000-4000-8000-000000000001"
const rows = Array.from({ length: 1002 }, (_, i) => ({ recorded_at: `row-${i}`, value_ars: i, value_usd: i, cost_ars: i, cost_usd: i, cost_basis_known: i !== 1001, valuation_complete: i !== 1000 }))
const rpc = vi.fn()

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date("2026-11-07T12:00:00Z"))
  vi.clearAllMocks()
  mocks.timezone.mockResolvedValue("America/Argentina/Buenos_Aires")
  mocks.scope.mockResolvedValue(id)
  rpc.mockResolvedValue({ data: rows, error: null })
  mocks.client.mockResolvedValue({ rpc })
})
afterEach(() => vi.useRealTimers())

it("returns the complete account series from one scoped read", async () => {
  const result = await getAccountValuationHistory(id, 90)
  expect(result).toEqual({ success: true, data: rows })
  expect(rpc).toHaveBeenCalledWith("investment_valuation_history", { p_since: "2026-08-09", p_account_id: id, p_scope_user_id: null })
})

it("returns the complete portfolio series using the selected owner scope", async () => {
  const result = await getPortfolioValuationHistory(90)
  expect(result).toEqual({ success: true, data: rows })
  expect(rpc).toHaveBeenCalledWith("investment_valuation_history", { p_since: "2026-08-09", p_account_id: null, p_scope_user_id: id })
})

it("fails closed on an RPC error", async () => {
  rpc.mockResolvedValue({ data: null, error: { message: "history unavailable" } })
  expect(await getPortfolioValuationHistory()).toEqual({ success: false, data: [], error: "history unavailable" })
})
