import { beforeEach, describe, expect, it, vi } from "vitest"
import { applyInvestmentOperation, executeInvestmentRequest, prepareInvestmentRequest } from "./adjustments"
import { createAsset, revalueAsset } from "./positions"
import type { createClient } from "@/lib/supabase/server"

const mocks = vi.hoisted(() => ({ client: vi.fn(), rpc: vi.fn(), track: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/features/market/actions", () => ({ addCryptoToTracked: mocks.track }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: async () => ({ id: "10000000-0000-4000-8000-000000000001", role: "admin" }) }))

const profile = { id: "10000000-0000-4000-8000-000000000001", role: "admin" }
const operation = { kind: "transfer" as const, account_id: "account", date: "2026-11-04", transaction: { amount: 10 } }

describe("direct investment receipt boundary", () => {
  beforeEach(() => { vi.clearAllMocks() })

  it("rejects missing keys before preparation can reach later side effects", async () => {
    await expect(prepareInvestmentRequest(undefined, "createAsset", {})).rejects.toThrow("La solicitud de la operación no es válida")
    expect(mocks.client).not.toHaveBeenCalled()
  })

  it("refuses an unkeyed crypto purchase before tracking or database access", async () => {
    const input = { accountId: "10000000-0000-4000-8000-000000000002", name: "Bitcoin", type: "crypto" as const, coinId: "bitcoin", coinSymbol: "BTC", quantity: 1, costCurrency: "USD" as const, costAmount: 10, openedAt: "2026-10-23", funding: "external" as const }
    expect(await createAsset(input)).toEqual({ success: false, error: "La solicitud de la operación no es válida" })
    expect(mocks.client).not.toHaveBeenCalled()
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.track).not.toHaveBeenCalled()
  })

  it("does not invent a request identity for unkeyed revaluations", async () => {
    mocks.client.mockResolvedValue({ rpc: mocks.rpc })
    mocks.rpc.mockImplementation(async (name: string) => name === "get_investment_request"
      ? { data: null, error: null }
      : { data: { reply: { success: true } }, error: null })
    const result = await revalueAsset({ assetId: "asset", statedValueUsd: 10 })
    expect(result).toMatchObject({ success: false, error: expect.any(String) })
    expect(mocks.rpc).not.toHaveBeenCalled()
  })

  it("preserves actionable validation after keyed receipt lookup", async () => {
    mocks.client.mockResolvedValue({ rpc: mocks.rpc })
    mocks.rpc.mockResolvedValue({ data: null, error: null })
    const key = { id: "10000000-0000-4000-8000-000000000002", actorId: profile.id }
    const input = { accountId: key.id, type: "stock" as const, name: "Holding", quantity: 4, costCurrency: "USD" as const, costAmount: 100, costBasisKnown: false, funding: "external" as const, openedAt: "2026-11-03" }
    expect(await createAsset(input, key)).toEqual({ success: false, error: "El costo desconocido se usa solo para tenencias que ya tenías, sin inventar un importe de compra" })
    expect(mocks.rpc.mock.calls).toEqual([["get_investment_request", { p_request_id: key.id, p_intent: { actorId: key.actorId, action: "createAsset", input } }]])
  })

  it("retries a provider-style revaluation with the exact original key and intent", async () => {
    mocks.client.mockResolvedValue({ rpc: mocks.rpc })
    mocks.rpc.mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: null, error: { message: "connection lost" } })
      .mockResolvedValueOnce({ data: null, error: null })
      .mockResolvedValueOnce({ data: { reply: { success: true } }, error: null })
    const key = { id: "10000000-0000-4000-8000-000000000002", actorId: profile.id }
    const input = { assetId: "asset", statedValueUsd: 10 }
    expect(await revalueAsset(input, key)).toMatchObject({ success: false, uncertain: true })
    expect(await revalueAsset(input, key)).toEqual({ success: true })
    const intent = { actorId: key.actorId, action: "revalueAsset", input }
    expect(mocks.rpc.mock.calls.map(([name, args]) => [name, args.p_request_id, args.p_intent])).toEqual([
      ["get_investment_request", key.id, intent], ["apply_investment_request", key.id, intent],
      ["get_investment_request", key.id, intent], ["apply_investment_request", key.id, intent],
    ])
  })

  it("refuses direct unkeyed execution without an RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null })
    const client = { rpc } as unknown as Awaited<ReturnType<typeof createClient>>
    expect(await executeInvestmentRequest(client, undefined, "apply_asset_change", {})).toMatchObject({ error: { message: expect.any(String) } })
    expect(rpc).not.toHaveBeenCalled()
  })

  it("refuses malformed request identities before any operation writes", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: { reply: { success: true } }, error: null })
    const from = vi.fn()
    const client = { rpc, from } as unknown as Awaited<ReturnType<typeof createClient>>
    const malformed = { id: "not-a-uuid", intent: { actorId: profile.id, action: "transfer", input: {} } }
    expect(await executeInvestmentRequest(client, malformed, "transfer", {})).toMatchObject({ error: { message: expect.any(String) } })
    expect(await applyInvestmentOperation(client, operation, undefined, profile, malformed)).toMatchObject({ error: { message: expect.any(String) } })
    expect(rpc).not.toHaveBeenCalled()
    expect(from).not.toHaveBeenCalled()
  })

  it("refuses an unkeyed transfer without inserting or calling an RPC", async () => {
    const rpc = vi.fn().mockResolvedValue({ data: null, error: null })
    const insert = vi.fn().mockResolvedValue({ error: null })
    const from = vi.fn().mockReturnValue({ insert })
    const client = { rpc, from } as unknown as Awaited<ReturnType<typeof createClient>>

    expect(await applyInvestmentOperation(client, operation, undefined, profile)).toMatchObject({ error: { message: expect.any(String) } })
    expect(rpc).not.toHaveBeenCalled()
    expect(from).not.toHaveBeenCalled()
    expect(insert).not.toHaveBeenCalled()
  })
})
