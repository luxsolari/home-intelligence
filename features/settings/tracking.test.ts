import { beforeEach, describe, expect, it, vi } from "vitest"
import { deleteMultipleSettings, deleteSetting, upsertMultipleSettings, upsertSetting } from "./actions"

const mocks = vi.hoisted(() => ({ rpc: vi.fn(), from: vi.fn(), client: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("next/headers", () => ({ cookies: vi.fn() }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: vi.fn(), getCurrentUser: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client, createServerClient: vi.fn() }))

beforeEach(() => {
  vi.resetAllMocks()
  mocks.rpc.mockResolvedValue({ error: null })
  mocks.client.mockResolvedValue({ rpc: mocks.rpc, from: mocks.from, auth: { getUser: async () => ({ data: { user: { id: "actor" } } }) } })
})

describe("tracking settings replacement", () => {
  const entries = [{ key: "tracked_cryptos", value: "bitcoin,tether" }, { key: "custom_cryptos", value: "[]" }]
  const snapshot = { tracked_cryptos: "bitcoin", custom_cryptos: "[]" }
  it("sends the original snapshot and the complete batch to one atomic write", async () => {
    expect(await upsertMultipleSettings(entries, snapshot)).toEqual({ success: true })
    expect(mocks.rpc).toHaveBeenCalledExactlyOnceWith("save_crypto_tracking", { p_entries: entries, p_expected: snapshot })
    expect(mocks.from).not.toHaveBeenCalled()
  })
  it("does not fall back to a blind upsert after a conflict", async () => {
    mocks.rpc.mockResolvedValue({ error: { code: "40001", message: "El seguimiento cambió" } })
    expect(await upsertMultipleSettings(entries, snapshot)).toEqual({ success: false, error: "El seguimiento cambió", conflict: true })
    expect(mocks.from).not.toHaveBeenCalled()
  })
  it("requires a snapshot before replacing tracking settings", async () => {
    expect(await upsertMultipleSettings(entries)).toMatchObject({ success: false, conflict: true })
    expect(mocks.rpc).not.toHaveBeenCalled()
    expect(mocks.from).not.toHaveBeenCalled()
  })
  it("rejects legacy key writes rather than reporting a filtered deletion as success", async () => {
    expect((await upsertSetting("tracked_cryptos", "bitcoin")).success).toBe(false)
    expect((await deleteSetting("custom_cryptos")).success).toBe(false)
    expect((await deleteMultipleSettings(["theme", "tracked_cryptos"])).success).toBe(false)
    expect(mocks.from).not.toHaveBeenCalled()
  })
})
