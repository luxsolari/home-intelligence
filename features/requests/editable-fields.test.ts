import { describe, expect, it } from "vitest"
import { findDisallowedFields } from "./editable-fields"

describe("findDisallowedFields", () => {
  it("accepts the columns the transaction form sends", () => {
    expect(
      findDisallowedFields("transaction", {
        description: "Cena",
        amount_ars: 1000,
        transaction_date: "2026-10-01",
        account_id: "a",
        updated_by: "u",
        updated_at: "2026-10-01T00:00:00Z",
      }),
    ).toEqual([])
  })

  it("rejects attribution and protected-row columns the review screen never shows", () => {
    expect(
      findDisallowedFields("transaction", {
        description: "Cena",
        created_by: "someone-else",
        is_account_opening_balance: true,
        is_projected: false,
      }),
    ).toEqual(["created_by", "is_account_opening_balance", "is_projected"])
  })

  it("rejects ownership changes on accounts and subscriptions", () => {
    expect(findDisallowedFields("account", { name: "Caja", created_by: "x" })).toEqual(["created_by"])
    expect(findDisallowedFields("subscription", { service_name: "Cine", created_by: "x" })).toEqual(["created_by"])
  })

  it("allows no asset columns", () => {
    expect(findDisallowedFields("asset", { name: "BTC" })).toEqual(["name"])
  })
})
