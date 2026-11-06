import { describe, expect, it } from "vitest"
import { withoutMovementCursor } from "./movement-navigation"

describe("movement cursor navigation", () => {
  it("removes the cursor while retaining transaction filters and fragment", () => {
    expect(withoutMovementCursor("/transacciones", "?year=2026&after=cursor&account=abc", "#registro"))
      .toBe("/transacciones?year=2026&account=abc#registro")
  })

  it("resets account detail and leaves other routes untouched", () => {
    expect(withoutMovementCursor("/cuentas/123", "?after=cursor", "")).toBe("/cuentas/123")
    expect(withoutMovementCursor("/activos", "?after=other", "")).toBeNull()
    expect(withoutMovementCursor("/transacciones", "?year=2026", "")).toBeNull()
  })
})
