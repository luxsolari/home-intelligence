import { describe, expect, it } from "vitest"
import { isGeneratedInvestmentTransfer } from "./generated-transfer-provenance"

describe("generated investment transfer provenance", () => {
  it("labels only transfers with a verified provenance record", () => {
    expect(isGeneratedInvestmentTransfer({ transaction_type: "transfer", investment_transfer_provenance: { transaction_id: "one" } })).toBe(true)
    expect(isGeneratedInvestmentTransfer({ transaction_type: "transfer", investment_transfer_provenance: null })).toBe(false)
    expect(isGeneratedInvestmentTransfer({ transaction_type: "expense", investment_transfer_provenance: { transaction_id: "one" } })).toBe(false)
  })
})
