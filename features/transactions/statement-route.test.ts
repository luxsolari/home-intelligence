import { beforeEach, describe, expect, it, vi } from "vitest"
import { NextRequest } from "next/server"
import { GET } from "@/app/api/statement/route"

const ACCOUNT = "20000000-0000-4000-8000-000000000001"
const mocks = vi.hoisted(() => ({ profile: vi.fn(), client: vi.fn(), rpc: vi.fn() }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: mocks.profile }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: async () => "America/Argentina/Buenos_Aires" }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))

const request = (query: string) => new NextRequest(`http://localhost/api/statement?account=${ACCOUNT}&${query}`)
const period = "format=csv&from=2026-11-01&to=2026-11-30"
const row = (id: number) => ({
  id: `row-${id}`, account_id: ACCOUNT, destination_account_id: null,
  transaction_date: "2026-11-01", transaction_type: "income", description: `Row ${id}`,
  amount_ars: 1, amount_usd_oficial: 0, amount_usd_crypto: 0, category: null, account: null, destination_account: null,
})
const snapshot = {
  account: { id: ACCOUNT, name: "Cuenta", currency: "ARS", initial_balance: 100, initial_balance_date: "2026-01-01" },
  rows: [row(1)],
  days: {
    "2026-10-31": { ars: 100, partial_ars: false },
    "2026-11-30": { ars: 101, partial_ars: false },
  },
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.profile.mockResolvedValue({ id: "user-1", role: "member" })
  mocks.client.mockResolvedValue({ rpc: mocks.rpc })
  mocks.rpc.mockResolvedValue({ data: snapshot, error: null })
})

describe("statement route", () => {
  it("requires a profile and rejects viewers before data access", async () => {
    mocks.profile.mockResolvedValue(null)
    expect((await GET(request(period))).status).toBe(401)
    mocks.profile.mockResolvedValue({ id: "viewer", role: "viewer" })
    expect((await GET(request(period))).status).toBe(403)
    expect(mocks.client).not.toHaveBeenCalled()
  })
  it("rejects invalid periods and account IDs before querying", async () => {
    expect((await GET(request("format=pdf&from=2026-02-30&to=2026-03-01"))).status).toBe(400)
    expect((await GET(new NextRequest("http://localhost/api/statement?account=bad&format=csv&preset=last-month"))).status).toBe(400)
    expect(mocks.client).not.toHaveBeenCalled()
  })
  it("uses one database RPC for movements and balance boundaries, including >1,000 rows", async () => {
    const rows = Array.from({ length: 1001 }, (_, i) => row(i))
    mocks.rpc.mockResolvedValueOnce({ error: null, data: { ...snapshot, rows, days: {
      ...snapshot.days, "2026-11-30": { ars: 1101, partial_ars: false },
    } } })
    const response = await GET(request(period))
    expect(response.status).toBe(200)
    expect((await response.text()).split("\n")).toHaveLength(1004)
    expect(mocks.rpc).toHaveBeenLastCalledWith("account_statement_snapshot", {
      p_account: ACCOUNT, p_from: "2026-11-01", p_to: "2026-11-30",
    })
    expect(mocks.rpc).toHaveBeenCalledOnce()
  })
  it("maps missing, unauthorized and oversized RPC results without exporting data", async () => {
    for (const [code, status] of [["P0002", 404], ["42501", 403], ["54000", 413]] as const) {
      mocks.rpc.mockResolvedValueOnce({ data: null, error: { code } })
      const response = await GET(request(period))
      expect(response.status).toBe(status)
      expect(response.headers.get("content-disposition")).toBeNull()
    }
  })
  it("generates PDF from the same snapshot", async () => {
    const response = await GET(request(period.replace("format=csv", "format=pdf")))
    expect(response.status).toBe(200)
    expect(response.headers.get("content-type")).toBe("application/pdf")
  })
  it("marks uncertain balances instead of claiming a number", async () => {
    mocks.rpc.mockResolvedValueOnce({ error: null, data: { ...snapshot, days: {
      ...snapshot.days, "2026-10-31": { ars: 100, partial_ars: true },
    } } })
    const response = await GET(request(period))
    expect(response.status).toBe(200)
    expect(await response.text()).toContain("No disponible")
  })
})
