import { describe, expect, it } from "vitest"
import { selectDiagnostics, shouldFetchDiagnostics, parseDiagnostics, previousClosingDate } from "./partial-diagnostics"

describe("diagnóstico de saldos", () => {
  it("calcula el cierre anterior en enero y años bisiestos", () => {
    expect(previousClosingDate(2026, 11)).toBe("2026-10-31")
    expect(previousClosingDate(2026, 1)).toBe("2025-12-31")
    expect(previousClosingDate(2024, 3)).toBe("2024-02-29")
    expect(previousClosingDate(1900, 3)).toBe("1900-02-28")
  })
  it("consulta solo para parciales del tablero", () => {
    expect(shouldFetchDiagnostics(false, [true], true)).toBe(false)
    expect(shouldFetchDiagnostics(true, [false, false], false)).toBe(false)
    expect(shouldFetchDiagnostics(true, [false, true], false)).toBe(true)
    expect(shouldFetchDiagnostics(true, [false], true)).toBe(true)
    expect(parseDiagnostics(null)).toEqual({ status: "unavailable" })
  })
  it("solo muestra causas de la moneda, fecha y etiqueta solicitadas", () => {
    const row = { label: "current", balance_date: "2026-11-08", currency: "ars", cause_code: "reference_missing_fx", kind: "account_reference", account_id: "a", transaction_id: null, description: "Cuenta", issue_date: null }
    expect(selectDiagnostics([row, { ...row, currency: "usd_crypto" }, { ...row, balance_date: "2026-11-07" }], "current", "ars", "2026-11-08")).toEqual([row])
  })
})
