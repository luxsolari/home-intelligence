import { describe, expect, it } from "vitest"
import { resolveEditMode } from "@/lib/permission-utils"
import type { MemberPermission } from "@/lib/types"

function perm(overrides: Partial<MemberPermission>): MemberPermission {
  return {
    id: "1",
    user_id: null,
    resource_type: "transaction",
    edit_mode: "request",
    others_member_edit_mode: "request",
    others_admin_edit_mode: "block",
    created_at: "",
    updated_at: "",
    ...overrides,
  }
}

const USER_A = "user-a"

describe("resolveEditMode — own scope", () => {
  it("returns per-user override when present", () => {
    const perms = [
      perm({ user_id: null,   resource_type: "transaction", edit_mode: "block" }),
      perm({ user_id: USER_A, resource_type: "transaction", edit_mode: "allow" }),
    ]
    expect(resolveEditMode(USER_A, "transaction", perms, "own")).toBe("allow")
  })

  it("falls back to global when no per-user row", () => {
    const perms = [perm({ user_id: null, resource_type: "transaction", edit_mode: "block" })]
    expect(resolveEditMode(USER_A, "transaction", perms, "own")).toBe("block")
  })

  it("defaults to 'request' when no rows exist", () => {
    expect(resolveEditMode(USER_A, "transaction", [], "own")).toBe("request")
  })
})

describe("resolveEditMode — others_member scope", () => {
  it("returns per-user others_member_edit_mode when present", () => {
    const perms = [
      perm({ user_id: null,   resource_type: "transaction", others_member_edit_mode: "block" }),
      perm({ user_id: USER_A, resource_type: "transaction", others_member_edit_mode: "allow" }),
    ]
    expect(resolveEditMode(USER_A, "transaction", perms, "others_member")).toBe("allow")
  })

  it("falls back to global others_member_edit_mode", () => {
    const perms = [perm({ user_id: null, resource_type: "transaction", others_member_edit_mode: "allow" })]
    expect(resolveEditMode(USER_A, "transaction", perms, "others_member")).toBe("allow")
  })

  it("defaults to 'request' when no rows exist", () => {
    expect(resolveEditMode(USER_A, "transaction", [], "others_member")).toBe("request")
  })
})

describe("resolveEditMode — others_admin scope", () => {
  it("returns per-user others_admin_edit_mode when present", () => {
    const perms = [
      perm({ user_id: null,   resource_type: "transaction", others_admin_edit_mode: "block" }),
      perm({ user_id: USER_A, resource_type: "transaction", others_admin_edit_mode: "request" }),
    ]
    expect(resolveEditMode(USER_A, "transaction", perms, "others_admin")).toBe("request")
  })

  it("falls back to global others_admin_edit_mode", () => {
    const perms = [perm({ user_id: null, resource_type: "transaction", others_admin_edit_mode: "request" })]
    expect(resolveEditMode(USER_A, "transaction", perms, "others_admin")).toBe("request")
  })

  it("defaults to 'block' when no rows exist", () => {
    expect(resolveEditMode(USER_A, "transaction", [], "others_admin")).toBe("block")
  })
})

describe("resolveEditMode — resource_type isolation", () => {
  it("does not cross resource types", () => {
    const perms = [perm({ user_id: USER_A, resource_type: "subscription", edit_mode: "allow" })]
    expect(resolveEditMode(USER_A, "transaction", perms, "own")).toBe("request")
  })
})

describe("resolveEditMode — scope defaults to own", () => {
  it("behaves as own scope when scope omitted", () => {
    const perms = [perm({ user_id: USER_A, resource_type: "transaction", edit_mode: "allow" })]
    expect(resolveEditMode(USER_A, "transaction", perms)).toBe("allow")
  })
})
