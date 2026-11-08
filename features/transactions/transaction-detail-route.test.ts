import { describe, expect, it, vi } from "vitest"
const mocks = vi.hoisted(() => ({ select: vi.fn(), eq: vi.fn(), maybeSingle: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: () => ({ select: mocks.select }) }) }))
import { GET } from "@/app/api/transactions/[id]/route"

describe("transaction detail route", () => {
  it("returns the projection and provenance without replacing cash fields", async () => {
    const row = { id: "abc", amount_ars: 0, amount_usd_oficial: 10, transaction_fx_projection: { ars: null, usd_oficial: 10, usd_crypto: null }, investment_transfer_provenance: { transaction_id: "abc" } }
    mocks.select.mockReturnValue({ eq: mocks.eq })
    mocks.eq.mockReturnValue({ maybeSingle: mocks.maybeSingle })
    mocks.maybeSingle.mockResolvedValue({ data: row, error: null })
    const response = await GET(new Request("http://localhost/api/transactions/abc"), { params: Promise.resolve({ id: "abc" }) })
    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({ success: true, data: row })
    expect(mocks.select.mock.calls[0][0]).toContain("transaction_fx_projection(ars, usd_oficial, usd_crypto)")
    expect(mocks.select.mock.calls[0][0]).toContain("investment_transfer_provenance(transaction_id)")
    expect(mocks.eq).toHaveBeenCalledWith("id", "abc")
  })
})
