import { describe, expect, it } from "vitest"
import {
  canConvertAccountType,
  getAccountTypeDefaults,
  matchesRequiredAccountType,
  matchesTransferCounterparty,
} from "./account-rules"

describe("account rules", () => {
  it("defaults savings inside and investments outside the global balance", () => {
    expect(getAccountTypeDefaults("savings").impactsBalance).toBe(true)
    expect(getAccountTypeDefaults("investment").impactsBalance).toBe(false)
  })

  it("matches explicit transfer endpoint account types", () => {
    expect(matchesRequiredAccountType("savings", "savings")).toBe(true)
    expect(matchesRequiredAccountType("investment", "savings")).toBe(false)
    expect(matchesRequiredAccountType("bank", null)).toBe(true)
  })

  it("keeps savings and investment transfer counterparties separate", () => {
    expect(matchesTransferCounterparty("bank", "savings")).toBe(true)
    expect(matchesTransferCounterparty("investment", "savings")).toBe(false)
    expect(matchesTransferCounterparty("savings", "investment")).toBe(false)
  })

  it("blocks investment to savings conversion while positions exist", () => {
    expect(canConvertAccountType("investment", "savings", {
      linkedAssetCount: 1,
      deploymentCount: 1,
    })).toEqual({
      allowed: false,
      reason: "Desvinculá todos los activos antes de convertir la cartera en reserva",
    })
  })

  it("allows clean investment/savings conversion in both directions", () => {
    expect(canConvertAccountType("investment", "savings", {
      linkedAssetCount: 0,
      deploymentCount: 0,
    }).allowed).toBe(true)
    expect(canConvertAccountType("savings", "investment", {
      linkedAssetCount: 0,
      deploymentCount: 0,
    }).allowed).toBe(true)
  })
})
