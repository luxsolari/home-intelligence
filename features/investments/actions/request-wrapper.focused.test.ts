import { beforeEach, describe, expect, it, vi } from "vitest"
import { createInvestmentAccount } from "./portfolio"

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), client: vi.fn(), revalidate: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: mocks.revalidate }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires" }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: async () => ({ id: "10000000-0000-4000-8000-000000000001", role: "admin" }) }))

const key = { id: "10000000-0000-4000-8000-000000000002", actorId: "10000000-0000-4000-8000-000000000001" }
const input = { name: "Cartera", currency: "USD" as const, color: "#123456", notes: null, amountArs: 0, amountUsd: 10, date: "2026-11-04" }
const intent = { actorId: key.actorId, action: "createInvestmentAccount", input }

beforeEach(() => { vi.resetAllMocks(); mocks.client.mockResolvedValue({ rpc: mocks.rpc }) })

describe("real account action request boundary", () => {
  it("replays the committed receipt after revalidation throws following a successful RPC", async () => {
    let receipt: { reply: { success: true; data: { id: string } } } | null = null
    let writes = 0
    mocks.rpc.mockImplementation(async (name: string) => {
      if (name === "get_investment_request") return { data: receipt, error: null }
      if (name === "apply_investment_request") {
        writes++
        receipt = { reply: { success: true, data: { id: "account-id" } } }
        return { data: { result: "account-id", ...receipt }, error: null }
      }
      throw new Error(`Unexpected RPC ${name}`)
    })
    mocks.revalidate.mockImplementationOnce(() => { throw new Error("cache failure after commit") })
    expect(await createInvestmentAccount(input, key)).toMatchObject({ success: false, error: "cache failure after commit" })
    expect(await createInvestmentAccount(input, key)).toEqual({ success: true, data: { id: "account-id" } })
    expect(writes).toBe(1)
    expect(mocks.rpc.mock.calls).toEqual([
      ["get_investment_request", { p_request_id: key.id, p_intent: intent }],
      ["apply_investment_request", { p_request_id: key.id, p_intent: intent, p_command: "create_cartera", p_args: input, p_reply: { success: true } }],
      ["get_investment_request", { p_request_id: key.id, p_intent: intent }],
    ])
  })
  it("stops on receipt lookup failure, then replays using the identical key and intent", async () => {
    mocks.rpc.mockResolvedValueOnce({ data: null, error: { code: "23514", message: "lookup unavailable" } })
      .mockResolvedValueOnce({ data: { reply: { success: true, data: { id: "account-id" } } }, error: null })
    expect(await createInvestmentAccount(input, key)).toMatchObject({ success: false, error: "lookup unavailable" })
    expect(await createInvestmentAccount(input, key)).toEqual({ success: true, data: { id: "account-id" } })
    expect(mocks.rpc.mock.calls).toEqual(Array(2).fill(["get_investment_request", { p_request_id: key.id, p_intent: intent }]))
  })
})
