import { describe, expect, it, vi } from "vitest"
import { createClient as createSupabaseClient } from "@supabase/supabase-js"
import { executeInvestmentRequest } from "./adjustments"
import { getInvestmentWriteError } from "@/features/investments/access"
import type { createClient } from "@/lib/supabase/server"

vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

const request = {
  id: "10000000-0000-4000-8000-000000000990",
  intent: { actorId: "10000000-0000-4000-8000-000000000001", action: "createAsset", input: { amount: 10, note: "original" } },
}

describe("uncertain investment writes", () => {
  it.each([
    { status: 0, error: { code: "ECONNRESET", message: "socket closed" } },
    { status: 429, error: { code: "23514", message: "rate limited", details: null, hint: null } },
    { status: 400, error: { code: "GATEWAY_ERROR", message: "upstream failure", details: null, hint: null } },
    { status: 400, error: { code: "23514", message: "unverified envelope" } },
  ])("treats non-SQL or unreliable response as uncertain: %j", async (response) => {
    const client = { rpc: vi.fn().mockResolvedValue({ data: null, ...response }) } as unknown as Awaited<ReturnType<typeof createClient>>
    const result = await executeInvestmentRequest(client, request, "apply_asset_change", {})
    expect(result.error).toMatchObject({ code: "HI_UNKNOWN" })
    expect(getInvestmentWriteError(result.error!)).toMatchObject({ uncertain: true })
  })

  it.each([502, 503, 504])("treats a coded HTTP %i as uncertain", async (status) => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({ code: "PGRST003", message: "upstream unavailable", details: null, hint: null }), { status }))
    const client = createSupabaseClient("http://localhost:54321", "test-key", { global: { fetch } }) as unknown as Awaited<ReturnType<typeof createClient>>
    expect((await executeInvestmentRequest(client, request, "apply_asset_change", {})).error).toMatchObject({ code: "HI_UNKNOWN" })
  })

  it.each(["network", "thrown", "empty", "malformed"])("retains uncertainty for %s responses", async (mode) => {
    const rpc = vi.fn()
    if (mode === "thrown" || mode === "network") rpc.mockRejectedValue(new Error("connection lost"))
    else rpc.mockResolvedValue({ data: mode === "empty" ? null : { reply: { success: false } }, error: null, status: 200 })
    const client = mode === "network"
      ? createSupabaseClient("http://localhost:54321", "test-key", { global: { fetch: rpc } }) as unknown as Awaited<ReturnType<typeof createClient>>
      : { rpc } as unknown as Awaited<ReturnType<typeof createClient>>
    const result = await executeInvestmentRequest(client, request, "apply_asset_change", {})
    expect(result.error).toMatchObject({ code: "HI_UNKNOWN" })
    expect(getInvestmentWriteError(result.error!)).toMatchObject({ uncertain: true })
  })

  it.each([[400, "23514"], [403, "42501"], [409, "23505"], [400, "P0001"]])("treats a SQL-shaped HTTP %i/%s envelope as uncertain", async (status, code) => {
    const error = { code, message: "Gateway could originate this envelope", details: null, hint: null }
    const fetch = vi.fn(async () => new Response(JSON.stringify(error), { status }))
    const client = createSupabaseClient("http://localhost:54321", "test-key", { global: { fetch } }) as unknown as Awaited<ReturnType<typeof createClient>>
    const result = await executeInvestmentRequest(client, request, "apply_asset_change", {})
    expect(result.error).toMatchObject({ code: "HI_UNKNOWN" })
    expect(getInvestmentWriteError(result.error!)).toMatchObject({ success: false, uncertain: true })
  })

  it("preserves a canceled receipt", async () => {
    const client = { rpc: vi.fn().mockResolvedValue({ data: { reply: { canceled: true, error: "Cancelada" } }, error: null, status: 200 }) } as unknown as Awaited<ReturnType<typeof createClient>>
    expect(await executeInvestmentRequest(client, request, "apply_asset_change", {})).toEqual({ error: { code: "HI_CANCELED", message: "Cancelada" } })
  })

  it("retains the exact request identity and intent after a coded gateway error following commit", async () => {
    const sent: unknown[] = []
    const fetch = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      sent.push(JSON.parse(String(init?.body)))
      return sent.length === 1
        ? new Response(JSON.stringify({ code: "23514", message: "gateway failure", details: null, hint: null }), { status: 400 })
        : new Response(JSON.stringify({ result: "saved", reply: { success: true } }), { status: 200 })
    })
    const client = createSupabaseClient("http://localhost:54321", "test-key", { global: { fetch } }) as unknown as Awaited<ReturnType<typeof createClient>>
    const first = await executeInvestmentRequest(client, request, "apply_asset_change", { p_asset: { amount: 10 } })
    expect(first.error).toMatchObject({ code: "HI_UNKNOWN" })
    expect(getInvestmentWriteError(first.error!)).toMatchObject({ success: false, uncertain: true })
    expect(await executeInvestmentRequest(client, request, "apply_asset_change", { p_asset: { amount: 10 } })).toEqual({ error: null, data: "saved" })
    expect(sent).toHaveLength(2)
    expect(sent[0]).toEqual(sent[1])
    expect(sent[0]).toMatchObject({ p_request_id: request.id, p_intent: request.intent })
  })
})
