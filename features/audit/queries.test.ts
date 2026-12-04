import { describe, expect, it, vi } from "vitest"
import type { AuditEffect } from "./queries"

vi.mock("server-only", () => ({}))
vi.mock("@/features/people/profiles", () => ({ getCurrentProfile: vi.fn() }))
vi.mock("@/features/settings/actions", () => ({ getSetting: vi.fn() }))
vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }))
vi.mock("@/lib/utils", () => ({ logServerError: vi.fn() }))

import { getAuditReferenceNames } from "./queries"

const account = "69da63f7-d685-43e3-b91d-19e8eb89f2c9"
const category = "c28e93a3-1fcd-41d0-adfe-5a9a04242f38"

describe("audit reference lookups", () => {
  it("batches duplicate references by table and retains partial results on lookup failure", async () => {
    const requests: { table: string; ids: string[]; filters: string[] }[] = []
    const client = {
      from: (table: string) => {
        const request = { table, ids: [] as string[], filters: [] as string[] }
        requests.push(request)
        const query = {
          select: () => query,
          in: (_field: string, ids: string[]) => { request.ids = ids; return query },
          is: (field: string, value: null) => { request.filters.push(`${field}:${value}`); return query },
          eq: (field: string, value: boolean) => { request.filters.push(`${field}:${value}`); return query },
          then: (resolve: (result: unknown) => void) => resolve(table === "categories"
            ? { data: null, error: { message: "unavailable" } }
            : { data: table === "accounts" ? [{ id: account, name: "Caja" }] : [{ id: account, full_name: "Lux" }], error: null }),
        }
        return query
      },
    } as unknown as Parameters<typeof getAuditReferenceNames>[0]
    const effects: AuditEffect[] = [{
      ordinal: 1, resource: "transaction", record_id: account, operation: "insert",
      before_values: { account_id: account, category_id: category },
      after_values: { account_id: account, created_by: account, operation_id: account },
      changed_fields: [],
    }]
    const names = await getAuditReferenceNames(client, effects)
    expect(requests.map((request) => [request.table, request.ids])).toEqual([
      ["accounts", [account]], ["categories", [category]], ["profiles", [account]],
    ])
    expect(requests.find((request) => request.table === "profiles")?.filters).toEqual(["deleted_at:null", "is_system:false"])
    expect(names.accounts?.[account]).toBe("Caja")
    expect(names.profiles?.[account]).toBe("Lux")
    expect(names.categories).toBeUndefined()
  })
})
