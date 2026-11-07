import { afterEach, describe, expect, it, vi } from "vitest"
import { applyInvestmentOperation } from "./adjustments"
import { createAsset, createDualInvestment, settleDualInvestment } from "./positions"
import { createInvestmentAccount, setInvestmentOpeningCash } from "./portfolio"
import type { createClient } from "@/lib/supabase/server"

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), track: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: async () => ({ id: "10000000-0000-4000-8000-000000000001", role: "admin" }) }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ rpc: mocks.rpc }) }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: async () => "America/Los_Angeles" }))
vi.mock("@/features/market/actions", () => ({ addCryptoToTracked: vi.fn() }))

const actor = "10000000-0000-4000-8000-000000000001"
const request = { id: "10000000-0000-4000-8000-000000000002", intent: { actorId: actor, action: "createAsset", input: {} } }
const profile = { id: actor, role: "admin" }

afterEach(() => vi.useRealTimers())

describe("investment event day", () => {
  it("rejects future holdings immediately after checking the receipt", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-11-07T01:00:00Z"))
    mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null })
    const input = { accountId: request.id, type: "crypto" as const, name: "Bitcoin", coinId: "bitcoin", coinSymbol: "BTC", quantity: 1, costCurrency: "USD" as const, costAmount: 1, funding: "external" as const, openedAt: "2026-11-07" }
    const result = await createAsset(input, { id: request.id, actorId: actor })
    expect(result.error).toContain("futura")
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual(["get_investment_request"])
  })
  it("rejects a future opening cash balance after checking the receipt", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-11-07T01:00:00Z"))
    mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null })
    const result = await createInvestmentAccount({ name: "Cartera", currency: "USD", color: "#123456", notes: null, amountArs: 0, amountUsd: 10, date: "2026-11-07" }, { id: request.id, actorId: actor })
    expect(result.error).toContain("futura")
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual(["get_investment_request"])
  })
  it("rejects a future date on an opening-cash edit", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-11-07T01:00:00Z"))
    const result = await setInvestmentOpeningCash({ accountId: request.id, amountArs: 0, amountUsd: 10, date: "2026-11-07" })
    expect(result.error).toContain("futura")
  })
  it("rejects future subscription and actual settlement while leaving expiry separate", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-11-07T01:00:00Z"))
    mocks.rpc.mockReset().mockResolvedValue({ data: null, error: null })
    const key = { id: request.id, actorId: actor }
    const subscription = { accountId: request.id, sourceAssetId: request.id, direction: "sell_high" as const, principalQuantity: 1, strikePrice: 1, apy: 1, subscribedAt: "2026-11-07", settlementDate: "2027-01-01" }
    expect((await createDualInvestment(subscription, key)).error).toContain("futura")
    expect((await settleDualInvestment({ dualInvestmentId: request.id, exercised: false, settledQuantity: 1, settledAssetId: request.id, settledAt: "2026-11-07" }, key)).error).toContain("futura")
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual(["get_investment_request", "get_investment_request"])
  })
  it("returns a committed receipt even if its date is now future", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-11-07T01:00:00Z"))
    mocks.rpc.mockReset().mockResolvedValue({ data: { reply: { success: true } }, error: null })
    const input = { accountId: request.id, type: "stock" as const, name: "Holding", quantity: 1, costCurrency: "USD" as const, costAmount: 1, funding: "external" as const, openedAt: "2099-01-01" }
    expect(await createAsset(input, { id: request.id, actorId: actor })).toEqual({ success: true })
    expect(mocks.rpc.mock.calls.map(([name]) => name)).toEqual(["get_investment_request"])
  })
  it("rejects tomorrow in the household timezone before a write", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-11-07T01:00:00Z"))
    const rpc = vi.fn()
    const client = { rpc } as unknown as Awaited<ReturnType<typeof createClient>>
    const result = await applyInvestmentOperation(client, { kind: "change", account_id: "a", date: "2026-11-07", asset: { id: "existing" }, movement: null }, undefined, profile, request)
    expect(result.error?.message).toContain("futura")
    expect(rpc).not.toHaveBeenCalled()
  })
  it("continues to allow an ordinary future-dated transfer", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-11-07T01:00:00Z"))
    const rpc = vi.fn().mockResolvedValue({ data: { result: "id", reply: { success: true } }, error: null })
    const client = { rpc } as unknown as Awaited<ReturnType<typeof createClient>>
    const result = await applyInvestmentOperation(client, { kind: "transfer", account_id: "a", date: "2099-01-01", transaction: { transaction_date: "2099-01-01" } }, undefined, profile, request)
    expect(result.error).toBeNull()
    expect(rpc).toHaveBeenCalledOnce()
  })
  it("forwards the real date of an external merge to the database", async () => {
    vi.useFakeTimers().setSystemTime(new Date("2026-11-07T01:00:00Z"))
    const rpc = vi.fn().mockResolvedValue({ data: { result: "id", reply: { success: true } }, error: null })
    const client = { rpc } as unknown as Awaited<ReturnType<typeof createClient>>
    await applyInvestmentOperation(client, { kind: "change", account_id: "a", date: "2026-11-06", asset: { id: "existing" }, movement: null }, undefined, profile, request)
    expect(rpc.mock.calls[0][1].p_args.p_asset.event_date).toBe("2026-11-06")
  })
})
