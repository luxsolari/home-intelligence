import { beforeEach, expect, it, vi } from "vitest"

const m = vi.hoisted(() => ({ profile: vi.fn(), owner: vi.fn(), permissions: vi.fn(), request: vi.fn(), mode: vi.fn(), revalidate: vi.fn(), admin: vi.fn(), rows: [] as { id: string }[], error: null as null | { message: string } }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: m.profile, getProfileById: m.owner }))
vi.mock("@/features/settings/actions", () => ({ getMemberPermissions: m.permissions }))
vi.mock("@/features/requests/actions", () => ({ requestDeletion: m.request, requestEdit: vi.fn() }))
vi.mock("@/lib/permission-utils", () => ({ resolveEditMode: m.mode }))
vi.mock("next/cache", () => ({ revalidatePath: m.revalidate }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: m.admin }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: () => ({
  select: () => ({ eq: () => ({ single: async () => ({ data: { created_by: "owner", is_account_opening_balance: false } }) }) }),
  delete: () => ({ eq: () => {
    const result = { data: m.rows, error: m.error }
    return Object.assign(Promise.resolve(result), { select: async () => result })
  } }),
}) }) }))
import { deleteMultipleTransactions, deleteTransaction } from "./actions"

beforeEach(() => {
  vi.clearAllMocks()
  m.profile.mockResolvedValue({ id: "editor", role: "member" })
  m.owner.mockResolvedValue({ role: "member" })
  m.permissions.mockResolvedValue({ data: [] })
  m.mode.mockReturnValue("allow")
  m.rows = []
  m.error = null
})

it("reports an RLS-filtered deletion as an error, including in bulk", async () => {
  expect(await deleteTransaction("other")).toEqual({ success: false, error: "No se pudo eliminar la transacción. Es posible que no exista o que no tengas permiso para eliminarla." })
  expect(await deleteMultipleTransactions(["other"])).toMatchObject({ successCount: 0, errorCount: 1, outcomes: [{ id: "other", status: "error" }] })
  expect(m.revalidate).not.toHaveBeenCalled()
  expect(m.admin).not.toHaveBeenCalled()
})

it.each([{ id: "owner", role: "member" }, { id: "admin", role: "admin" }])("returns success for a confirmed deletion as $role", async (profile) => {
  m.profile.mockResolvedValue(profile)
  m.rows = [{ id: "row" }]
  expect(await deleteTransaction("row")).toEqual({ success: true })
  expect(m.revalidate).toHaveBeenCalled()
  expect(m.admin).not.toHaveBeenCalled()
})

it("preserves pending approvals without performing a delete", async () => {
  m.mode.mockReturnValue("request")
  m.request.mockResolvedValue({ success: true })
  expect(await deleteTransaction("other")).toEqual({ success: true, pending: true })
  expect(m.request).toHaveBeenCalledWith("transaction", "other")
  expect(m.admin).not.toHaveBeenCalled()
})

it("propagates database errors", async () => {
  m.error = { message: "database error" }
  expect(await deleteTransaction("other")).toEqual({ success: false, error: "database error", unknown: true })
})
