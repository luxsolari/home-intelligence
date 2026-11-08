import { describe, expect, it } from "vitest"
import { transactionFxDisplay } from "./transaction-fx-display"

describe("transaction FX display", () => {
  it("preserves null as unpriced and zero as a known value", () => {
    expect(transactionFxDisplay({ amount_ars: 0, amount_usd_oficial: 10, amount_usd_crypto: 0, transaction_fx_projection: { ars: null, usd_oficial: -10, usd_crypto: 0 } })).toEqual({ ars: null, usd_oficial: -10, usd_crypto: 0 })
  })
  it("uses raw values only when no projection was requested", () => {
    expect(transactionFxDisplay({ amount_ars: 4, amount_usd_oficial: 5, amount_usd_crypto: 6 })).toEqual({ ars: 4, usd_oficial: 5, usd_crypto: 6 })
  })
})
