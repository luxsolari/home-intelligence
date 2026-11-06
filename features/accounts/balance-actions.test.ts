import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ snapshot: vi.fn(), scope: vi.fn(), profile: vi.fn(), client: vi.fn() }))
vi.mock("@/lib/account-balance-snapshot", () => ({ getAccountBalanceSnapshot: mocks.snapshot }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: mocks.scope, getMemberPermissions: vi.fn() }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: mocks.profile, getProfileById: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }))
vi.mock("@/features/requests/actions", () => ({ requestDeletion: vi.fn(), requestEdit: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))

import { getAccountTransactions, getDayEndBalances } from "./actions"

describe("day-end balance snapshots", () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mocks.scope.mockResolvedValue("mine")
    mocks.profile.mockResolvedValue({ id: "user" })
    mocks.snapshot.mockResolvedValue({
      accountIds: ["a"], balances: { a: 421604.01 },
      days: { "2026-09-08": { ars: 621604.01, usd: 0 }, "2026-09-09": { ars: 421604.01, usd: 0 } },
      hasArs: true, hasUsd: false,
    })
  })

  it("keeps a previous closing balance unchanged by a later reserve transfer", async () => {
    const result = await getDayEndBalances({ dates: ["2026-09-08", "2026-09-09"], accountId: "a" })
    expect(result.success).toBe(true)
    expect(result.balances["2026-09-08"].ars).toBe(621604.01)
    expect(result.balances["2026-09-09"].ars).toBe(421604.01)
    expect(mocks.snapshot).toHaveBeenCalledWith({ mine: true, dates: ["2026-09-08", "2026-09-09"], accountIds: ["a"] })
  })

  it("reports a failed snapshot instead of returning a successful balance", async () => {
    mocks.snapshot.mockRejectedValue(new Error("unavailable"))
    const result = await getDayEndBalances({ dates: ["2026-09-08"] })
    expect(result.success).toBe(false)
    expect(result.balances).toEqual({})
  })
})

describe("account movement scope", () => {
  const accountId = "20000000-0000-4000-8000-000000000010"

  beforeEach(() => {
    vi.clearAllMocks()
    mocks.scope.mockResolvedValue("mine")
    mocks.profile.mockResolvedValue({ id: "user" })
  })

  it("returns all visible movements for an owned account without filtering the movement author", async () => {
    const filters: Array<[string, unknown]> = []
    const accountQuery = { select: () => accountQuery, eq: () => accountQuery, maybeSingle: async () => ({ data: { id: accountId }, error: null }) }
    const transactionQuery = { select: () => transactionQuery, eq: (key: string, value: unknown) => { filters.push([key, value]); return transactionQuery },
      or: () => transactionQuery, order: () => transactionQuery, limit: () => transactionQuery,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: [{ id: "other-authored" }], error: null }).then(resolve) }
    mocks.client.mockResolvedValue({ from: (table: string) => table === "accounts" ? accountQuery : transactionQuery })
    expect(await getAccountTransactions(accountId)).toMatchObject({ success: true, transactions: [{ id: "other-authored" }] })
    expect(filters).not.toContainEqual(["created_by", "user"])
  })

  it("rejects another person's account in mine scope before reading movements", async () => {
    const from = vi.fn(() => {
      const query = { select: () => query, eq: () => query, maybeSingle: async () => ({ data: null, error: null }) }
      return query
    })
    mocks.client.mockResolvedValue({ from })
    expect((await getAccountTransactions(accountId)).success).toBe(false)
    expect(from).toHaveBeenCalledTimes(1)
    expect(from).toHaveBeenCalledWith("accounts")
  })
})
