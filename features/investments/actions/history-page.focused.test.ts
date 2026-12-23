import { beforeEach, describe, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ client: vi.fn(), profile: vi.fn(), scope: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: mocks.profile }))
vi.mock("@/features/investments/read-model", () => ({ getScopeUserId: mocks.scope }))

import { getInvestmentAccountHistoryPage } from "./history"

const accountId = "21000000-0000-4000-8000-000000000001"
const page = { items: [], totalCount: 0, allCount: 0, page: 1, pageSize: 25, assets: [] }

function setup(account: { id: string } | null = { id: accountId }, rpcResult: { data: unknown; error: unknown } = { data: page, error: null }) {
  const accountFilters: Array<[string, unknown]> = []
  const accountQuery = {
    select: () => accountQuery,
    eq: (key: string, value: unknown) => { accountFilters.push([key, value]); return accountQuery },
    maybeSingle: async () => ({ data: account, error: null }),
  }
  const rpc = vi.fn().mockResolvedValue(rpcResult)
  mocks.client.mockResolvedValue({ from: (table: string) => table === "accounts" ? accountQuery : null, rpc })
  return { rpc, accountFilters }
}

beforeEach(() => {
  vi.clearAllMocks()
  mocks.profile.mockResolvedValue({ id: "user", role: "admin" })
  mocks.scope.mockResolvedValue(null)
})

describe("investment account history page", () => {
  it("requests one bounded page with validated filters", async () => {
    const { rpc, accountFilters } = setup()
    const result = await getInvestmentAccountHistoryPage(accountId, { page: 2, query: "  compra btc  ", type: "buy", assetId: "31000000-0000-4000-8000-000000000001", from: "2026-01-01", to: "2026-12-31" })
    expect(result).toEqual({ success: true, data: page })
    expect(accountFilters).toEqual([["type", "investment"], ["id", accountId]])
    expect(rpc).toHaveBeenCalledWith("investment_account_history_page", {
      p_account_id: accountId,
      p_page: 2,
      p_page_size: 25,
      p_query: "compra btc",
      p_type: "buy",
      p_asset_id: "31000000-0000-4000-8000-000000000001",
      p_from: "2026-01-01",
      p_to: "2026-12-31",
    })
  })

  it("honors an allowed page size preference", async () => {
    const { rpc } = setup()
    await getInvestmentAccountHistoryPage(accountId, { pageSize: 50 })
    expect(rpc).toHaveBeenCalledWith("investment_account_history_page", expect.objectContaining({ p_page_size: 50 }))
  })

  it("enforces mine scope and rejects an account outside it", async () => {
    const { rpc, accountFilters } = setup(null)
    mocks.scope.mockResolvedValue("user")
    expect(await getInvestmentAccountHistoryPage(accountId)).toEqual({ success: false, error: "Cartera no encontrada" })
    expect(accountFilters).toContainEqual(["created_by", "user"])
    expect(rpc).not.toHaveBeenCalled()
  })

  it("defaults an invalid page and rejects invalid filters before querying", async () => {
    const { rpc } = setup()
    await getInvestmentAccountHistoryPage(accountId, { page: 0 })
    expect(rpc).toHaveBeenCalledWith("investment_account_history_page", expect.objectContaining({ p_page: 1 }))
    expect(await getInvestmentAccountHistoryPage(accountId, { type: "unknown" })).toEqual({ success: false, error: "El tipo de operación no es válido" })
    expect(await getInvestmentAccountHistoryPage(accountId, { from: "2026-02-31" })).toEqual({ success: false, error: "Las fechas del filtro no son válidas" })
    expect(await getInvestmentAccountHistoryPage(accountId, { assetId: "bad" })).toEqual({ success: false, error: "El activo no es válido" })
  })

  it("fails closed on an RPC error or malformed response", async () => {
    const { rpc } = setup({ id: accountId }, { data: null, error: { message: "unavailable" } })
    expect(await getInvestmentAccountHistoryPage(accountId)).toEqual({ success: false, error: "No se pudo cargar el historial de movimientos" })
    rpc.mockResolvedValue({ data: { items: [] }, error: null })
    expect(await getInvestmentAccountHistoryPage(accountId)).toEqual({ success: false, error: "No se pudo cargar el historial de movimientos" })
  })
})
