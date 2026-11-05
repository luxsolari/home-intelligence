import { beforeEach, describe, expect, it, vi } from "vitest"
import { addCryptoToTracked, getCryptoTrackingSettings, getTrackedCryptoOptions } from "./actions"
import { collectTrackedCoinIds } from "./crypto"

const mocks = vi.hoisted(() => ({ profile: vi.fn(), rpc: vi.fn(), client: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: mocks.profile }))
vi.mock("@/features/settings/actions", () => ({ getHouseholdTimezone: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/lib/utils", () => ({ logServerError: vi.fn() }))

let settings: Record<string, string | null>
let globals: Record<string, string | null>
let readError: string | null
let readErrorTable: string
beforeEach(() => {
  vi.resetAllMocks()
  readError = null
  readErrorTable = "user_settings"
  globals = {}
  settings = { tracked_cryptos: "bitcoin", custom_cryptos: "[]" }
  mocks.profile.mockResolvedValue({ id: "actor", role: "member" })
  mocks.rpc.mockResolvedValue({ data: null, error: null })
  mocks.client.mockResolvedValue({ rpc: mocks.rpc, from: (table: string) => {
    const query = {
      select: () => query, order: () => query, in: () => query, eq: () => query,
      then: (resolve: (value: unknown) => unknown) => Promise.resolve({
        data: Object.entries(table === "user_settings" ? settings : table === "settings" ? globals : {}).map(([key, value]) => ({ key, value })),
        error: table === readErrorTable && readError ? { message: readError } : null,
      }).then(resolve),
    }
    return query
  } })
})

describe("crypto tracking persistence", () => {
  it("returns an explicitly empty watchlist with its exact save snapshot", async () => {
    settings = { tracked_cryptos: "", custom_cryptos: "[]" }
    expect(await getTrackedCryptoOptions()).toMatchObject({ success: true, data: [], snapshot: { tracked_cryptos: "", custom_cryptos: "[]" } })
  })
  it("delegates the addition to one atomic database operation", async () => {
    expect(await addCryptoToTracked(" new-coin ", "new", "New Coin")).toEqual({ success: true })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("add_tracked_crypto", { p_coin_id: "new-coin", p_symbol: "NEW", p_name: "New Coin" })
  })
  it("keeps canonical coin metadata when buying from a user-named position", async () => {
    await addCryptoToTracked("tether", "USDT", "USDT en spot")
    expect(mocks.rpc).toHaveBeenCalledWith("add_tracked_crypto", { p_coin_id: "tether", p_symbol: "USDT", p_name: "Tether" })
  })
  it.each(["settings", "user_settings"])("reports failed %s reads instead of displaying default options", async (table) => {
    readErrorTable = table
    readError = "Read unavailable"
    expect((await getTrackedCryptoOptions()).success).toBe(false)
  })
  it("returns a failed atomic persistence result instead of reporting success", async () => {
    mocks.rpc.mockResolvedValue({ data: null, error: { message: "Write rejected" } })
    expect(await addCryptoToTracked("new-coin", "NEW", "New Coin")).toEqual({ success: false, error: "Write rejected" })
  })
  it.each([null, { role: "viewer" }, { role: "member", deleted_at: "2026-11-03" }])("rejects unauthorized tracking writes: %j", async (profile) => {
    mocks.profile.mockResolvedValue(profile)
    expect((await addCryptoToTracked("new-coin", "NEW", "New Coin")).success).toBe(false)
    expect(mocks.rpc).not.toHaveBeenCalled()
  })
  it("respects explicit null personal overrides when global values exist", async () => {
    globals = { tracked_cryptos: "global-only-coin", custom_cryptos: "[]" }
    settings = { tracked_cryptos: null, custom_cryptos: null }
    expect(await getCryptoTrackingSettings()).toEqual({})
  })
  it("preserves distinct coin identities when symbols collide", async () => {
    settings.tracked_cryptos = "coin-a,coin-b"
    settings.custom_cryptos = JSON.stringify([{ id: "coin-a", symbol: "SAME", name: "A" }, { id: "coin-b", symbol: "SAME", name: "B" }])
    expect((await getTrackedCryptoOptions()).data.map((coin) => coin.coin_id)).toEqual(["coin-a", "coin-b"])
  })
})

describe("household quote sync coverage", () => {
  it("unites personal lists and holdings without duplicates or invalid provider IDs", () => {
    expect(collectTrackedCoinIds(["bitcoin,tether", "new-coin, bitcoin", null], ["held-coin", "tether", "bad&id=oops"]))
      .toEqual(["bitcoin", "tether", "new-coin", "held-coin"])
  })
})
