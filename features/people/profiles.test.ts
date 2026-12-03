import { beforeEach, describe, expect, it, vi } from "vitest"
import { changePassword, deactivateUser, getCurrentProfile, resetUserPassword } from "./profiles"

const mocks = vi.hoisted(() => ({
  client: vi.fn(), admin: vi.fn(), user: vi.fn(), profile: vi.fn(),
  begin: vi.fn(), finish: vi.fn(), ban: vi.fn(), signIn: vi.fn(), password: vi.fn(), temporary: vi.fn(),
}))

vi.mock("react", () => ({ cache: (fn: unknown) => fn }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: mocks.client }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: mocks.admin }))
vi.mock("@/lib/utils", () => ({ logServerError: vi.fn() }))
vi.mock("@/features/people/credentials", () => ({ generateTemporaryPassword: mocks.temporary }))
vi.mock("@/lib/constants", () => ({ isDemoMode: () => false, MIN_PASSWORD_LENGTH: 8 }))

const calls: string[] = []
let profile: Record<string, unknown> | null

beforeEach(() => {
  vi.resetAllMocks()
  calls.length = 0
  profile = { id: "admin-1", role: "admin", deleted_at: null, is_system: false }
  mocks.user.mockResolvedValue({ data: { user: { id: "admin-1", email: "admin@example.test" } }, error: null })
  mocks.profile.mockImplementation(async () => ({ data: profile, error: null }))
  mocks.begin.mockImplementation(async () => { calls.push("profile"); return { data: "operation-1", error: null } })
  mocks.finish.mockImplementation(async () => { calls.push("outcome"); return { error: null } })
  mocks.temporary.mockReturnValue("temporary-password")
  mocks.ban.mockImplementation(async () => { calls.push("ban"); return { error: null } })
  const read = { select: () => read, eq: () => read, single: mocks.profile }
  mocks.client.mockResolvedValue({
    from: () => read,
    auth: { getUser: mocks.user, signInWithPassword: mocks.signIn, updateUser: mocks.password },
  })
  mocks.admin.mockReturnValue({
    rpc: (name: string, args: unknown) => {
      if (name === "begin_audited_auth_change") return mocks.begin(args)
      if (name === "finish_audited_auth_change") return mocks.finish(args)
      throw new Error(`Unexpected RPC: ${name}`)
    },
    auth: { admin: { updateUserById: mocks.ban } },
  })
})

describe("retained Auth sessions", () => {
  for (const role of ["admin", "member", "viewer"]) {
    it(`rejects a deactivated ${role} despite a valid Auth user`, async () => {
      profile = { ...profile, role, deleted_at: "2026-10-23T00:00:00Z" }
      expect(await getCurrentProfile()).toBeNull()
    })
    it(`keeps an active ${role}`, async () => {
      profile = { ...profile, role }
      expect(await getCurrentProfile()).toEqual(profile)
    })
  }
  it("rejects missing and system profiles", async () => {
    profile = null
    expect(await getCurrentProfile()).toBeNull()
    profile = { id: "system", is_system: true, deleted_at: null }
    expect(await getCurrentProfile()).toBeNull()
  })
  it("fails closed on a profile read error", async () => {
    mocks.profile.mockResolvedValue({ data: null, error: { message: "unavailable" } })
    expect(await getCurrentProfile()).toBeNull()
  })
  it("does not reauthenticate or change passwords for a deactivated profile", async () => {
    profile = { ...profile, deleted_at: "2026-10-23T00:00:00Z" }
    expect((await changePassword("old-password", "new-password")).success).toBe(false)
    expect(mocks.signIn).not.toHaveBeenCalled()
    expect(mocks.password).not.toHaveBeenCalled()
  })
  it("retains password changes for an active profile", async () => {
    mocks.signIn.mockResolvedValue({ error: null })
    mocks.password.mockResolvedValue({ error: null })
    expect(await changePassword("old-password", "new-password")).toEqual({ success: true })
    expect(mocks.signIn).toHaveBeenCalledOnce()
    expect(mocks.password).toHaveBeenCalledWith({ password: "new-password" })
  })
})

describe("deactivation failure order", () => {
  it("marks the profile inactive before banning Auth sessions", async () => {
    expect(await deactivateUser("target-1")).toEqual({ success: true })
    expect(calls).toEqual(["profile", "ban", "outcome"])
    expect(mocks.ban).toHaveBeenCalledWith("target-1", { ban_duration: "876000h" })
    expect(mocks.finish).toHaveBeenCalledWith({ p_actor: "admin-1", p_operation: "operation-1", p_outcome: "confirmed" })
  })
  for (const failure of ["error", "missing"]) {
    it(`does not ban when the profile update returns ${failure}`, async () => {
      mocks.begin.mockResolvedValue({ data: null, error: { message: failure === "error" ? "unavailable" : "missing" } })
      expect((await deactivateUser("target-1")).success).toBe(false)
      expect(mocks.ban).not.toHaveBeenCalled()
    })
  }
  it("reports a failed Auth ban after the profile has been disabled", async () => {
    mocks.ban.mockImplementation(async () => { calls.push("ban"); return { error: { message: "unavailable" } } })
    const result = await deactivateUser("target-1")
    expect(calls).toEqual(["profile", "ban", "outcome"])
    expect(result.success).toBe(false)
    expect(result.error).toContain("El perfil quedó desactivado")
    expect(mocks.begin).toHaveBeenCalledOnce()
  })
  it("reports the disabled profile when the Auth request throws", async () => {
    mocks.ban.mockRejectedValue(new Error("network unavailable"))
    const result = await deactivateUser("target-1")
    expect(result.success).toBe(false)
    expect(result.error).toContain("El perfil quedó desactivado")
    expect(calls).toEqual(["profile", "outcome"])
    expect(mocks.finish).toHaveBeenCalledWith({ p_actor: "admin-1", p_operation: "operation-1", p_outcome: "unknown" })
  })
  for (const role of ["member", "viewer", "deactivated-admin"]) {
    it(`rejects deactivation by ${role} before privileged work`, async () => {
      profile = { ...profile, role: role === "deactivated-admin" ? "admin" : role,
        deleted_at: role === "deactivated-admin" ? "2026-10-23T00:00:00Z" : null }
      expect((await deactivateUser("target-1")).success).toBe(false)
      expect(mocks.admin).not.toHaveBeenCalled()
    })
  }
  it("rejects self-deactivation before privileged work", async () => {
    expect((await deactivateUser("admin-1")).success).toBe(false)
    expect(mocks.admin).not.toHaveBeenCalled()
  })
})

describe("administrator password reset auditing", () => {
  it("records intent and outcome without sending the temporary password to the audit store", async () => {
    expect(await resetUserPassword("target-1")).toEqual({ success: true, password: "temporary-password" })
    expect(calls).toEqual(["profile", "ban", "outcome"])
    expect(mocks.begin).toHaveBeenCalledWith({ p_actor: "admin-1", p_target: "target-1", p_kind: "password_reset" })
    expect(mocks.ban).toHaveBeenCalledWith("target-1", { password: "temporary-password" })
    expect(mocks.finish).toHaveBeenCalledWith({ p_actor: "admin-1", p_operation: "operation-1", p_outcome: "confirmed" })
  })

  it("records a definite provider rejection without returning a password", async () => {
    mocks.ban.mockResolvedValue({ error: { status: 422 } })
    expect(await resetUserPassword("target-1")).toMatchObject({ success: false })
    expect(mocks.finish).toHaveBeenCalledWith({ p_actor: "admin-1", p_operation: "operation-1", p_outcome: "rejected" })
  })

  it("does not call Auth when intent cannot be recorded", async () => {
    mocks.begin.mockResolvedValue({ data: null, error: { message: "unavailable" } })
    expect(await resetUserPassword("target-1")).toMatchObject({ success: false })
    expect(mocks.ban).not.toHaveBeenCalled()
  })
})
