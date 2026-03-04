import { describe, expect, it } from "vitest"
import {
  calculateExpenseRate,
  calculateMonthOverMonthChange,
  calculateSavingsRate,
  getCurrentWeight,
  resolveExpenseProjectedValue,
  resolveIncomeProjectedValue,
  resolveProjectionModel,
  resolveProjectionSensitivity,
} from "./projections"

describe("projections math", () => {
  it("returns null MoM when previous is zero and current is non-zero", () => {
    expect(calculateMonthOverMonthChange(100, 0)).toBeNull()
  })

  it("returns 0 MoM when both current and previous are zero", () => {
    expect(calculateMonthOverMonthChange(0, 0)).toBe(0)
  })

  it("calculates savings and expense rates", () => {
    expect(calculateSavingsRate(100, 40)).toBe(60)
    expect(calculateExpenseRate(100, 40)).toBe(40)
  })

  it("returns 0 rates when income is zero or negative", () => {
    expect(calculateSavingsRate(0, 100)).toBe(0)
    expect(calculateExpenseRate(0, 100)).toBe(0)
  })

  it("resolves projection model with fallback", () => {
    expect(resolveProjectionModel("actual_to_date", "prorated_current")).toBe("actual_to_date")
    expect(resolveProjectionModel("invalid", "last_month")).toBe("last_month")
    expect(resolveProjectionModel(null, "prorated_current")).toBe("prorated_current")
  })

  it("resolves projection sensitivity with fallback", () => {
    expect(resolveProjectionSensitivity("aggressive", "normal")).toBe("aggressive")
    expect(resolveProjectionSensitivity("invalid", "conservative")).toBe("conservative")
    expect(resolveProjectionSensitivity(null, "normal")).toBe("normal")
  })

  it("uses direct values for non-projected modes", () => {
    expect(resolveIncomeProjectedValue("actual_to_date", 500, 700, 10, 30, "normal")).toBe(500)
    expect(resolveIncomeProjectedValue("last_month", 500, 700, 10, 30, "normal")).toBe(700)

    expect(resolveExpenseProjectedValue("actual_to_date", 200, 300, 10, 30, "normal")).toBe(200)
    expect(resolveExpenseProjectedValue("last_month", 200, 300, 10, 30, "normal")).toBe(300)
  })

  it("blends historical and prorated current in prorated_current mode", () => {
    const projected = resolveExpenseProjectedValue("prorated_current", 300, 600, 10, 30, "normal")
    expect(projected).toBeGreaterThan(300)
    expect(projected).toBeLessThan(900)
  })

  it("falls back to prorated current when last-month value is not available", () => {
    expect(resolveIncomeProjectedValue("prorated_current", 300, 0, 10, 30, "normal")).toBe(900)
    expect(resolveExpenseProjectedValue("prorated_current", 100, 0, 10, 30, "normal")).toBe(300)
  })

  it("applies sensitivity weighting (conservative < normal < aggressive early month)", () => {
    const elapsedDays = 5
    const daysInMonth = 30

    const conservative = getCurrentWeight(elapsedDays, daysInMonth, "conservative")
    const normal = getCurrentWeight(elapsedDays, daysInMonth, "normal")
    const aggressive = getCurrentWeight(elapsedDays, daysInMonth, "aggressive")

    expect(conservative).toBeLessThan(normal)
    expect(normal).toBeLessThan(aggressive)
  })
})
