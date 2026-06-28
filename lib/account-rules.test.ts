import { describe, expect, it } from "vitest"
import {
  canConvertAccountType,
  getAccountTypeDefaults,
  matchesRequiredAccountType,
  matchesTransferCounterparty,
} from "./account-rules"

describe("account rules", () => {
  it("excludes only legacy accounts from the global balance", () => {
    expect(getAccountTypeDefaults("bank").impactsBalance).toBe(true)
    expect(getAccountTypeDefaults("savings").impactsBalance).toBe(true)
    expect(getAccountTypeDefaults("cash").impactsBalance).toBe(true)
    expect(getAccountTypeDefaults("legacy").impactsBalance).toBe(false)
  })

  it("matches explicit transfer endpoint account types", () => {
    expect(matchesRequiredAccountType("savings", "savings")).toBe(true)
    expect(matchesRequiredAccountType("bank", "savings")).toBe(false)
    expect(matchesRequiredAccountType("bank", null)).toBe(true)
  })

  it("keeps savings transfer counterparties separate from savings accounts", () => {
    expect(matchesTransferCounterparty("bank", "savings")).toBe(true)
    expect(matchesTransferCounterparty("savings", "savings")).toBe(false)
    expect(matchesTransferCounterparty("cash", null)).toBe(true)
  })

  it("gates investment carteras the same way as savings", () => {
    expect(matchesTransferCounterparty("bank", "investment")).toBe(true)
    expect(matchesTransferCounterparty("investment", "investment")).toBe(false)
    expect(matchesTransferCounterparty("savings", "investment")).toBe(true)
  })

  it("treats investment as off the global balance by default", () => {
    expect(getAccountTypeDefaults("investment").impactsBalance).toBe(false)
  })

  it("blocks account type conversions between different types", () => {
    expect(canConvertAccountType("bank", "savings")).toEqual({
      allowed: false,
      reason: "Esta conversión de tipo de cuenta no está permitida",
    })
  })

  it("allows same-type 'conversion' (no-op)", () => {
    expect(canConvertAccountType("bank", "bank").allowed).toBe(true)
    expect(canConvertAccountType("savings", "savings").allowed).toBe(true)
  })
})
