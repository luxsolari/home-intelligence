import { beforeEach, expect, it, vi } from "vitest"

const mocks = vi.hoisted(() => ({ profile: vi.fn(), deleted: [] as string[] }))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: mocks.profile, getProfileById: vi.fn() }))
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ from: () => ({
  select: () => ({ eq: (_field: string, id: string) => ({ single: async () => ({ data: id === "protected" ? { is_account_opening_balance: true } : {} }) }) }),
  delete: () => ({ eq: (_field: string, id: string) => ({ select: async () => {
    mocks.deleted.push(id)
    return id === "failed" ? { data: null, error: { message: "denied" } } : { data: [{ id }], error: null }
  } }) }),
}) }) }))
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }))
vi.mock("@/features/requests/actions", () => ({ requestDeletion: vi.fn(), requestEdit: vi.fn() }))
vi.mock("@/features/settings/actions", () => ({ getMemberPermissions: vi.fn() }))
import { deleteMultipleTransactions } from "./actions"

beforeEach(() => { mocks.deleted.length = 0; mocks.profile.mockReset(); mocks.profile.mockResolvedValue({ role: "admin", id: "user" }) })
it("stops after an uncertain deletion and does not repeat duplicate targets", async () => {
  const result = await deleteMultipleTransactions(["ok", "failed", "protected", "ok"])
  expect(result).toEqual({ successCount: 1, pendingCount: 0, errorCount: 0, errors: [], outcomes: [
    { id: "ok", status: "success" }, { id: "failed", status: "unknown" }, { id: "protected", status: "unattempted" },
  ] })
  expect(mocks.deleted).toEqual(["ok", "failed"])
})
it("continues after a definite protected-transaction rejection", async () => {
  const result = await deleteMultipleTransactions(["protected", "ok", "ok"])
  expect(result).toEqual({ successCount: 1, pendingCount: 0, errorCount: 1, errors: ["La conciliación inicial se elimina junto con la cuenta"], outcomes: [
    { id: "protected", status: "error" }, { id: "ok", status: "success" },
  ] })
  expect(mocks.deleted).toEqual(["ok"])
})
it("marks each distinct target failed when bulk authorization is denied", async () => {
  mocks.profile.mockResolvedValue(null)
  const result = await deleteMultipleTransactions(["a", "b", "a"])
  expect(result).toMatchObject({ errorCount: 2, outcomes: [{ id: "a", status: "error" }, { id: "b", status: "error" }] })
  expect(mocks.deleted).toEqual([])
})
