import { beforeEach, describe, expect, it, vi } from "vitest"
import type { Profile } from "@/features/people/profiles"
import { clearDataCategory, getClearCategoryImpact, getSetting, setPageSize, upsertMultipleGlobalSettings } from "./actions"

const { upsertMock, fromMock, rpcMock, getCurrentProfileMock, getCurrentUserMock } = vi.hoisted(() => ({
  upsertMock: vi.fn(),
  fromMock: vi.fn(),
  rpcMock: vi.fn(),
  getCurrentProfileMock: vi.fn(),
  getCurrentUserMock: vi.fn(),
}))

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    from: fromMock,
    rpc: rpcMock,
    auth: { getUser: async () => ({ data: { user: { id: "admin-1" } } }) },
  })),
}))

vi.mock("@/features/people/profiles", () => ({
  getCurrentProfile: getCurrentProfileMock,
  getCurrentUser: getCurrentUserMock,
}))

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}))

const ADMIN_PROFILE: Profile = {
  id: "admin-1",
  full_name: "Admin Tester",
  role: "admin",
  avatar_color: "#000000",
  avatar_url: null,
  created_at: "2026-01-01T00:00:00.000Z",
  updated_at: "2026-01-01T00:00:00.000Z",
  deleted_at: null,
  deleted_by: null,
}

const MEMBER_PROFILE: Profile = {
  ...ADMIN_PROFILE,
  id: "member-1",
  role: "member",
}

describe("selective clear authorization", () => {
  beforeEach(() => { fromMock.mockClear(); rpcMock.mockReset(); getCurrentProfileMock.mockReset() })
  it("rejects non-admin and invalid categories before database access", async () => {
    getCurrentProfileMock.mockResolvedValue(MEMBER_PROFILE)
    expect((await clearDataCategory("transactions")).success).toBe(false)
    expect(fromMock).not.toHaveBeenCalled()
    getCurrentProfileMock.mockResolvedValue(ADMIN_PROFILE)
    expect((await clearDataCategory("profiles" as "transactions")).success).toBe(false)
    expect(fromMock).not.toHaveBeenCalled()
  })
  it("calls the audited category RPC once and reports its result", async () => {
    getCurrentProfileMock.mockResolvedValue(ADMIN_PROFILE)
    rpcMock.mockResolvedValueOnce({ error: null }).mockResolvedValueOnce({ error: { message: "denied" } })
    expect(await clearDataCategory("subscriptions")).toEqual({ success: true })
    expect(rpcMock).toHaveBeenCalledWith("clear_household_category", { p_category: "subscriptions" })
    expect((await clearDataCategory("accounts")).success).toBe(false)
    expect(rpcMock).toHaveBeenCalledTimes(2)
  })
  it("refuses a non-atomic account clear in the shared demo", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true")
    try {
      getCurrentProfileMock.mockResolvedValue(ADMIN_PROFILE)
      expect((await getClearCategoryImpact("accounts")).success).toBe(false)
      expect((await clearDataCategory("accounts")).success).toBe(false)
      expect(fromMock).not.toHaveBeenCalled()
      expect(rpcMock).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllEnvs()
    }
  })
  it("previews the selected category and linked account movements without modifying data", async () => {
    getCurrentProfileMock.mockResolvedValue(ADMIN_PROFILE)
    const query = {
      select: vi.fn(),
      gte: vi.fn(),
      eq: vi.fn(),
      or: vi.fn(),
      then: (resolve: (result: unknown) => unknown) => Promise.resolve({ count: 3, error: null }).then(resolve),
    }
    query.select.mockReturnValue(query); query.gte.mockReturnValue(query)
    query.eq.mockReturnValue(query); query.or.mockReturnValue(query)
    fromMock.mockReturnValue(query)
    expect(await getClearCategoryImpact("accounts")).toEqual({ success: true, count: 3, linkedTransactions: 3 })
    expect(fromMock.mock.calls.map(([table]) => table)).toEqual(["accounts", "transactions"])
    expect(query.or).toHaveBeenCalledWith("account_id.not.is.null,destination_account_id.not.is.null")
    expect(rpcMock).not.toHaveBeenCalled()
  })
})

describe("settings actions", () => {
  beforeEach(() => {
    upsertMock.mockReset()
    fromMock.mockReset()
    fromMock.mockReturnValue({ upsert: upsertMock })
    getCurrentProfileMock.mockReset()
    getCurrentUserMock.mockReset()
  })

  it("reads personal and global settings through the request-cached user in one pass", async () => {
    getCurrentUserMock.mockResolvedValue({ id: "admin-1" })
    fromMock.mockImplementation((table: string) => ({
      select: () =>
        table === "user_settings"
          ? { eq: () => Promise.resolve({ data: [{ key: "projection_sensitivity", value: "normal" }], error: null }) }
          : Promise.resolve({ data: [{ key: "projection_sensitivity", value: "last_month" }], error: null }),
    }))

    expect(await getSetting("projection_sensitivity")).toBe("normal")
    expect(getCurrentUserMock).toHaveBeenCalledOnce()
    expect(fromMock).toHaveBeenCalledWith("settings")
    expect(fromMock).toHaveBeenCalledWith("user_settings")
  })

  it("writes every entry in a single upsert call when the caller is admin", async () => {
    getCurrentProfileMock.mockResolvedValue(ADMIN_PROFILE)
    upsertMock.mockResolvedValue({ error: null })

    const entries = [
      { key: "projection_model", value: "prorated_current" },
      { key: "projection_sensitivity", value: "normal" },
      { key: "projection_include_transfers", value: "true" },
      { key: "projection_include_scheduled_expenses", value: "true" },
    ]
    const result = await upsertMultipleGlobalSettings(entries)

    expect(result).toEqual({ success: true })
    expect(fromMock).toHaveBeenCalledTimes(1)
    expect(fromMock).toHaveBeenCalledWith("settings")
    expect(upsertMock).toHaveBeenCalledTimes(1)
    const [rows, options] = upsertMock.mock.calls[0]
    expect(rows).toHaveLength(4)
    expect(rows.map((row: { key: string }) => row.key)).toEqual([
      "projection_model",
      "projection_sensitivity",
      "projection_include_transfers",
      "projection_include_scheduled_expenses",
    ])
    expect(options).toEqual({ onConflict: "key" })
  })

  it("rejects the write without touching the database when the caller is not admin", async () => {
    getCurrentProfileMock.mockResolvedValue(MEMBER_PROFILE)

    const result = await upsertMultipleGlobalSettings([{ key: "projection_model", value: "last_month" }])

    expect(result).toEqual({ success: false, error: "Sin permisos" })
    expect(fromMock).not.toHaveBeenCalled()
    expect(upsertMock).not.toHaveBeenCalled()
  })

  it("rejects the write when there is no authenticated profile", async () => {
    getCurrentProfileMock.mockResolvedValue(null)

    const result = await upsertMultipleGlobalSettings([{ key: "projection_model", value: "last_month" }])

    expect(result).toEqual({ success: false, error: "No autenticado" })
    expect(fromMock).not.toHaveBeenCalled()
  })

  it("validates and persists the per-user page size preference", async () => {
    upsertMock.mockResolvedValue({ error: null })
    expect(await setPageSize(30)).toEqual({ success: false, error: "La cantidad por página no es válida" })
    expect(upsertMock).not.toHaveBeenCalled()
    expect(await setPageSize(50)).toEqual({ success: true })
    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({ user_id: "admin-1", key: "page_size", value: "50" }),
      { onConflict: "user_id, key" },
    )
  })

  it("surfaces a database failure instead of reporting success", async () => {
    getCurrentProfileMock.mockResolvedValue(ADMIN_PROFILE)
    upsertMock.mockResolvedValue({ error: { message: "connection reset" } })

    const result = await upsertMultipleGlobalSettings([
      { key: "projection_model", value: "prorated_current" },
      { key: "projection_sensitivity", value: "normal" },
    ])

    expect(result).toEqual({ success: false, error: "connection reset" })
  })
  it("rejects an invalid timezone without touching the database", async () => {
    // The upsert* actions take an arbitrary (key, value) and Server Actions are
    // network-callable, so validating only the first-run schema would leave
    // this open. See TD-004.
    getCurrentProfileMock.mockResolvedValue(ADMIN_PROFILE)

    const result = await upsertMultipleGlobalSettings([{ key: "user_timezone", value: "hello world" }])

    expect(result).toEqual({ success: false, error: '"hello world" no es una zona horaria válida' })
    expect(fromMock).not.toHaveBeenCalled()
    expect(upsertMock).not.toHaveBeenCalled()
  })

  it("still writes a valid timezone", async () => {
    getCurrentProfileMock.mockResolvedValue(ADMIN_PROFILE)
    upsertMock.mockResolvedValue({ error: null })

    const result = await upsertMultipleGlobalSettings([{ key: "user_timezone", value: "America/Montevideo" }])

    expect(result).toEqual({ success: true })
    expect(upsertMock).toHaveBeenCalledTimes(1)
  })
})
