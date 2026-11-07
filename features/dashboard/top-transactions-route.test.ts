import { beforeEach, describe, expect, it, vi } from "vitest"
const mocks = vi.hoisted(() => ({ top: vi.fn() }))
vi.mock("@/features/transactions/queries", () => ({ getTopTransactionsByAmount: mocks.top }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: async () => "UTC" }))
import { GET } from "@/app/api/dashboard/top-transactions/route"
const request = (query: string) => new Request(`http://localhost/api/dashboard/top-transactions?${query}`)
beforeEach(() => { mocks.top.mockReset(); mocks.top.mockResolvedValue([]) })
describe("top transactions route", () => {
  it("uses the supplied snapshot date rather than the server clock", async () => {
    const response = await GET(request("scope=month&referenceDate=2024-02-29"))
    expect(response.status).toBe(200)
    expect(mocks.top).toHaveBeenCalledWith({ limit: 5, month: 2, year: 2024 })
  })
  it.each(["", "2024-02-30", "2024-2-01", "garbage"]) ("rejects invalid current reference date %s", async (date) => {
    const response = await GET(request(`scope=month&referenceDate=${date}`))
    expect(response.status).toBe(400)
    expect(mocks.top).not.toHaveBeenCalled()
  })
  it("retains unfiltered historical behavior", async () => {
    expect((await GET(request("scope=all"))).status).toBe(200)
    expect(mocks.top).toHaveBeenCalledWith({ limit: 5, month: undefined, year: undefined })
  })
  it("reports query failures instead of a successful empty result", async () => {
    mocks.top.mockRejectedValue(new Error("db failed"))
    const response = await GET(request("scope=month&referenceDate=2024-02-29"))
    expect(response.status).toBe(500)
    expect(await response.json()).toMatchObject({ success: false })
  })
})
