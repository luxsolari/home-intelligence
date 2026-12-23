import { beforeEach, expect, it, vi } from "vitest"
import { getInvestmentAccountDetail, setInvestmentOpeningCash } from "./portfolio"

const mocks = vi.hoisted(() => ({ client: vi.fn(), derive: vi.fn(), profile: vi.fn(), permission: vi.fn() }))
vi.mock("server-only", () => ({}))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: mocks.profile }))
vi.mock("@/features/investments/read-model", () => ({ deriveInvestmentData: mocks.derive, emptyBuckets: vi.fn(), getAccountCash: vi.fn(), getScopeUserId: vi.fn() }))
vi.mock("@/features/investments/access", () => ({ canMutateInvestmentAccount: mocks.permission, revalidateInvestmentPaths: vi.fn(), getErrorMessage: (error: Error) => error.message, getInvestmentWriteError: (error: { message: string }) => ({ success: false, error: error.message }) }))

const id = "10000000-0000-4000-8000-000000000001"
function setup(opening: { data: unknown; error: { message: string } | null }) {
  const writes = vi.fn().mockResolvedValue({ error: null })
  const update = vi.fn(() => ({ eq: writes }))
  const singleFilters: Record<string, unknown>[] = []
  const from = vi.fn((table: string) => {
    const filters: Record<string, unknown> = {}
    const q = { select: () => q, eq: (key: string, val: unknown) => { filters[key] = val; return q }, order: () => q, or: () => q,
      maybeSingle: async () => { singleFilters.push({ table, ...filters }); return opening },
      insert: writes, update,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({ data: table === "investment_movements" && filters.type === "opening" ? [opening.data] : [], error: null }).then(resolve),
    }
    return q
  })
  mocks.client.mockResolvedValue({ from })
  return { from, writes, update, singleFilters }
}
beforeEach(() => {
  vi.clearAllMocks()
  const account = { id, name: "Wallet" }
  mocks.derive.mockResolvedValue({ accounts: [account], summaries: new Map([[id, { account, cash_ars: 123, cash_usd: 4 }]]), assetsByAccount: new Map(), closedByAccount: new Map(), dualByAccount: new Map(), dualClosedByAccount: new Map(), rates: {} })
  mocks.profile.mockResolvedValue({ id, role: "admin" })
  mocks.permission.mockResolvedValue({ allowed: true })
})
it("reads opening cash independently of the paged history", async () => {
  const { singleFilters } = setup({ data: { id: "opening", amount_ars: 123, amount_usd: 4 }, error: null })
  const result = await getInvestmentAccountDetail(id)
  expect(result).toMatchObject({ success: true, data: { opening_cash: { ars: 123, usd: 4 } } })
  if (result.success && result.data) expect("history" in result.data).toBe(false)
  expect(singleFilters).toEqual([{ table: "investment_movements", account_id: id, type: "opening" }])
})
it("preserves the opening when the unchanged form values are saved", async () => {
  const { writes, update } = setup({ data: { id: "opening", amount_ars: 123, amount_usd: 4 }, error: null })
  const detail = await getInvestmentAccountDetail(id)
  if (!detail.success || !detail.data) throw new Error(detail.error)
  const cash = detail.data.opening_cash
  expect(await setInvestmentOpeningCash({ accountId: id, amountArs: cash.ars, amountUsd: cash.usd })).toEqual({ success: true })
  expect(update).toHaveBeenCalledWith({ amount_ars: 123, amount_usd: 4 })
  expect(writes).toHaveBeenCalledWith("id", "opening")
})
it("treats an absent opening as zero", async () => {
  setup({ data: null, error: null })
  expect(await getInvestmentAccountDetail(id)).toMatchObject({ success: true, data: { opening_cash: { ars: 0, usd: 0 } } })
})
it("does not query opening cash for an account outside the derived scope", async () => {
  const { from } = setup({ data: { amount_ars: 999, amount_usd: 1 }, error: null })
  expect(await getInvestmentAccountDetail("other")).toMatchObject({ success: false, error: "Cartera no encontrada" })
  expect(from).not.toHaveBeenCalled()
})
it("rejects a write before accessing movements when account permission is denied", async () => {
  const { from } = setup({ data: null, error: null })
  mocks.permission.mockResolvedValue({ allowed: false, error: "Sin permisos" })
  expect(await setInvestmentOpeningCash({ accountId: id, amountArs: 123, amountUsd: 4 })).toMatchObject({ success: false, error: "Sin permisos" })
  expect(from).not.toHaveBeenCalled()
})
it("fails closed when the dedicated opening read fails", async () => {
  setup({ data: null, error: { message: "opening unavailable" } })
  expect(await getInvestmentAccountDetail(id)).toMatchObject({ success: false, error: "opening unavailable" })
})
it("does not insert or update if checking for an existing opening fails", async () => {
  const { writes } = setup({ data: null, error: { message: "opening unavailable" } })
  expect(await setInvestmentOpeningCash({ accountId: id, amountArs: 123, amountUsd: 4 })).toMatchObject({ success: false, error: "opening unavailable" })
  expect(writes).not.toHaveBeenCalled()
})
