import { describe, expect, it } from "vitest"
import { periodBounds, selectPeriodDiagnostics, parsePeriodDiagnostics } from "./period-diagnostics"

describe("period diagnostics", () => {
  it("uses exact exclusive bounds across year boundaries and filters currency and label", () => {
    expect(periodBounds(2026, 1, "previous")).toEqual({ start: "2025-12-01", end: "2026-01-01" })
    expect(periodBounds(2026, 12, "year")).toEqual({ start: "2026-01-01", end: "2027-01-01" })
    const row = { label: "previous", start_date: "2025-12-01", end_date: "2026-01-01", currency: "ars", cause_code: "generated_transfer_missing_fx", account_id: null, transaction_id: null, description: null, issue_date: "2025-12-31" }
    expect(selectPeriodDiagnostics([row, {...row, end_date: "2025-12-31"}, {...row, currency: "usd_crypto"}], "previous", "ars", 2026, 1)).toEqual([row])
  })
  it("fails closed on malformed payload", () => {
    expect(parsePeriodDiagnostics([{ label: "current" }])).toEqual({ status: "unavailable" })
  })
})
