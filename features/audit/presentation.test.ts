import { describe, expect, it } from "vitest"
import { auditReferenceIds, auditReferenceLabel } from "./presentation"
import type { AuditEffect } from "./queries"

const account = "69da63f7-d685-43e3-b91d-19e8eb89f2c9"
const category = "c28e93a3-1fcd-41d0-adfe-5a9a04242f38"

describe("audit reference labels", () => {
  it("collects only recognized UUID references from both sides of a diff", () => {
    const effects: AuditEffect[] = [{
      ordinal: 1, resource: "transaction", record_id: account, operation: "update",
      before_values: { account_id: account, category_id: category, operation_id: account, description: account },
      after_values: { destination_account_id: account, category_id: null, created_by: "not-a-uuid" },
      changed_fields: [],
    }]
    const ids = auditReferenceIds(effects)
    expect([...ids.accounts]).toEqual([account])
    expect([...ids.categories]).toEqual([category])
    expect(ids.profiles.size).toBe(0)
  })

  it("keeps the ID with its current name and falls back when the record is gone", () => {
    const names = { accounts: { [account]: "Cuenta principal" } }
    expect(auditReferenceLabel("transaction", "account_id", account, "America/Argentina/Buenos_Aires", names))
      .toBe(`Cuenta principal · ${account}`)
    expect(auditReferenceLabel("transaction", "category_id", category, "America/Argentina/Buenos_Aires", names))
      .toBe(category)
    expect(auditReferenceLabel("transaction", "category_id", null, "America/Argentina/Buenos_Aires", names))
      .toBe("Sin valor")
  })

  it("resolves the row ID by its resource without treating unrelated IDs as names", () => {
    expect(auditReferenceLabel("account", "id", account, "UTC", { accounts: { [account]: "Caja" } }))
      .toBe(`Caja · ${account}`)
    expect(auditReferenceLabel("transaction", "id", account, "UTC", { accounts: { [account]: "Caja" } }))
      .toBe(account)
    expect(auditReferenceLabel("subscription_category", "id", category, "UTC", {
      subscription_categories: { [category]: "Servicios" },
    })).toBe(`Servicios · ${category}`)
    expect(auditReferenceLabel("subscription", "id", account, "UTC", {
      subscriptions: { [account]: "Servicio" },
    })).toBe(`Servicio · ${account}`)
  })
})
