import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ client: vi.fn(), scope: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/features/settings/actions", () => ({ getDataScope: mocks.scope, getGlobalSetting: vi.fn() }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: vi.fn() }))

import { getTransactions, getTransactionsPage } from "./queries"

const ranges: Array<[number, number]> = []
const limits: number[] = []

function setup(count = 25) {
  ranges.length = 0
  limits.length = 0
  const query: Record<string, unknown> = {}
  let range: [number, number] | null = null
  query.select = () => query
  query.order = () => query
  query.eq = () => query
  query.or = () => query
  query.range = (from: number, to: number) => { range = [from, to]; ranges.push(range); return query }
  query.limit = (value: number) => { limits.push(value); return query }
  query.then = (resolve: (value: unknown) => unknown) => {
    const data = range && range[0] >= count ? [] : [{ id: `row-${range?.[0] ?? "limit"}` }]
    return Promise.resolve({ data, count, error: null }).then(resolve)
  }
  mocks.client.mockResolvedValue({ from: () => query })
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.scope.mockResolvedValue("all")
})

describe("transaction page queries", () => {
  it("uses a counted range for the requested page", async () => {
    setup(25)
    const result = await getTransactionsPage({ page: 2, pageSize: 10 })
    expect(ranges).toEqual([[10, 19]])
    expect(result).toMatchObject({ totalCount: 25, page: 2, pageSize: 10 })
    expect(result.transactions).toHaveLength(1)
  })

  it("clamps an out-of-range page to the last available page", async () => {
    setup(25)
    const result = await getTransactionsPage({ page: 99, pageSize: 10 })
    expect(ranges).toEqual([[980, 989], [20, 29]])
    expect(result).toMatchObject({ totalCount: 25, page: 3, pageSize: 10 })
    expect(result.transactions).toEqual([{ id: "row-20" }])
  })

  it("keeps the existing limit path for non-paged callers", async () => {
    setup(25)
    const rows = await getTransactions({ limit: 5 })
    expect(limits).toEqual([5])
    expect(ranges).toEqual([])
    expect(rows).toHaveLength(1)
  })
})
