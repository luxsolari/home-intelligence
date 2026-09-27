import { describe, expect, it } from "vitest"
import {
  calculateExpenseRate,
  calculateMonthOverMonthChange,
  calculateSavingsRate,
  getCurrentWeight,
  isProjectionDegenerate,
  resolveExpenseProjectedValue,
  resolveExpenseProjectedValueWithFloor,
  resolveIncomeProjectedValue,
  resolveProjectionModel,
  resolveProjectionSensitivity,
  computeProjectedKpis,
  buildProjectionConfigChips,
  resolveProjectionSplit,
} from "./rules"
import type { Account, Transaction } from "@/lib/types"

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

  it("flags degenerate rates: non-positive income or |rate| over the threshold", () => {
    expect(isProjectionDegenerate(0, 40)).toBe(true)
    expect(isProjectionDegenerate(-100, 40)).toBe(true)
    expect(isProjectionDegenerate(100, 301)).toBe(true)
    expect(isProjectionDegenerate(100, -301)).toBe(true)
  })

  it("does not flag a normal rate as degenerate", () => {
    expect(isProjectionDegenerate(100, 40)).toBe(false)
    expect(isProjectionDegenerate(100, -40)).toBe(false)
    expect(isProjectionDegenerate(100, 300)).toBe(false)
  })

  it("expense floor: returns the statistical value when scheduled expenses are excluded", () => {
    expect(resolveExpenseProjectedValueWithFloor("prorated_current", 600, 450, 200, false)).toBe(600)
  })

  it("expense floor: floors up to the known total when it exceeds the statistical estimate", () => {
    // known = actual 450 + scheduled 300 = 750, which is greater than the statistical 600
    expect(resolveExpenseProjectedValueWithFloor("prorated_current", 600, 450, 300, true)).toBe(750)
  })

  it("expense floor: keeps the statistical estimate when it already exceeds the known total", () => {
    // known = actual 450 + scheduled 50 = 500, which is less than the statistical 600
    expect(resolveExpenseProjectedValueWithFloor("prorated_current", 600, 450, 50, true)).toBe(600)
  })

  it("expense floor: is a no-op under actual_to_date regardless of the toggle", () => {
    expect(resolveExpenseProjectedValueWithFloor("actual_to_date", 450, 450, 300, true)).toBe(450)
  })
})

function makeTransaction(overrides: Partial<Transaction>): Transaction {
  return {
    id: "1",
    category_id: null,
    description: null,
    amount_ars: 0,
    amount_usd_oficial: 0,
    amount_usd_crypto: 0,
    transaction_type: "expense",
    is_balance_deducting: false,
    transfer_direction: null,
    is_recurring: false,
    payment_method: null,
    is_tax_deductible: null,
    debt_name: null,
    is_gross_amount: false,
    transaction_date: "2026-07-01",
    month: 7,
    year: 2026,
    notes: null,
    created_by: null,
    updated_by: null,
    created_at: "2026-07-01T00:00:00Z",
    updated_at: "2026-07-01T00:00:00Z",
    is_projected: true,
    ...overrides,
  }
}

function makeAccount(overrides: Partial<Account>): Account {
  return {
    id: "included",
    name: "Cuenta",
    type: "bank",
    currency: "ARS",
    initial_balance: 0,
    initial_balance_date: "2026-01-01",
    impacts_balance: true,
    color: "#000000",
    icon: "wallet",
    is_active: true,
    notes: null,
    created_by: null,
    updated_by: null,
    created_at: "",
    updated_at: "",
    ...overrides,
  }
}

describe("computeProjectedKpis", () => {
  it("returns zeros for empty array", () => {
    const result = computeProjectedKpis([])
    expect(result.totalExpenses).toBe(0)
    expect(result.totalIncome).toBe(0)
    expect(result.balance).toBe(0)
    expect(result.unconfirmedCount).toBe(0)
  })

  it("sums expenses correctly", () => {
    const transactions = [
      makeTransaction({ transaction_type: "expense", amount_ars: 380000 }),
      makeTransaction({ transaction_type: "expense", amount_ars: 140000 }),
    ]
    const result = computeProjectedKpis(transactions)
    expect(result.totalExpenses).toBe(520000)
    expect(result.totalIncome).toBe(0)
    expect(result.balance).toBe(-520000)
    expect(result.unconfirmedCount).toBe(2)
  })

  it("sums income correctly", () => {
    const transactions = [makeTransaction({ transaction_type: "income", amount_ars: 900000 })]
    const result = computeProjectedKpis(transactions)
    expect(result.totalIncome).toBe(900000)
    expect(result.totalExpenses).toBe(0)
    expect(result.balance).toBe(900000)
  })

  it("computes net balance: income minus expenses", () => {
    const transactions = [
      makeTransaction({ transaction_type: "income", amount_ars: 900000 }),
      makeTransaction({ transaction_type: "expense", amount_ars: 520000 }),
    ]
    const result = computeProjectedKpis(transactions)
    expect(result.balance).toBe(380000)
  })

  it("counts transfers in unconfirmedCount but excludes from totals", () => {
    const transactions = [
      makeTransaction({ transaction_type: "transfer", amount_ars: 50000 }),
      makeTransaction({ transaction_type: "income", amount_ars: 100000 }),
    ]
    const result = computeProjectedKpis(transactions)
    expect(result.totalExpenses).toBe(0)
    expect(result.totalIncome).toBe(100000)
    expect(result.unconfirmedCount).toBe(2)
  })

  it("excludes projected movements assigned to accounts outside the balance perimeter", () => {
    const transactions = [
      makeTransaction({ transaction_type: "expense", amount_ars: 50_000, account_id: "excluded" }),
      makeTransaction({ transaction_type: "income", amount_ars: 100_000, account_id: "included" }),
    ]
    const accounts = [
      makeAccount({ id: "included", impacts_balance: true }),
      makeAccount({ id: "excluded", impacts_balance: false }),
    ]

    const result = computeProjectedKpis(transactions, accounts)
    expect(result.totalExpenses).toBe(0)
    expect(result.totalIncome).toBe(100_000)
    expect(result.balance).toBe(100_000)
  })

  it("counts projected transfers crossing into the balance perimeter", () => {
    const transactions = [
      makeTransaction({
        transaction_type: "transfer",
        amount_ars: 25_000,
        account_id: "excluded",
        destination_account_id: "included",
      }),
    ]
    const accounts = [
      makeAccount({ id: "included", impacts_balance: true }),
      makeAccount({ id: "excluded", impacts_balance: false }),
    ]

    expect(computeProjectedKpis(transactions, accounts).balance).toBe(25_000)
  })
})

describe("resolveProjectionSplit", () => {
  it("divide la barra segun la tasa de ahorro en un mes normal", () => {
    const split = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: 34.97,
      expenseRate: 65.03,
      savingsAmount: 1_432_000,
      expenseAmount: 2_664_000,
    })

    expect(split.mode).toBe("ratio")
    expect(split.savingsBarWidth).toBeCloseTo(34.97)
    expect(split.expenseBarWidth).toBeCloseTo(65.03)
  })

  it("las dos porciones de la barra siempre suman 100", () => {
    const split = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: 12.5,
      expenseRate: 87.5,
      savingsAmount: 100,
      expenseAmount: 700,
    })

    expect(split.savingsBarWidth + split.expenseBarWidth).toBeCloseTo(100)
  })

  it("clampea la barra a 100% gasto cuando se gasta de mas", () => {
    const split = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: -12.4,
      expenseRate: 112.4,
      savingsAmount: -124_000,
      expenseAmount: 1_124_000,
    })

    expect(split.mode).toBe("ratio")
    expect(split.savingsBarWidth).toBe(0)
    expect(split.expenseBarWidth).toBe(100)
  })

  it("conserva los porcentajes reales sin clampear para las etiquetas", () => {
    const split = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: -12.4,
      expenseRate: 112.4,
      savingsAmount: -124_000,
      expenseAmount: 1_124_000,
    })

    expect(split.savingsPercent).toBeCloseTo(-12.4)
    expect(split.expensePercent).toBeCloseTo(112.4)
  })

  it("clampea la barra a 100% ahorro cuando los gastos son negativos", () => {
    const split = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: 130,
      expenseRate: -30,
      savingsAmount: 1_300,
      expenseAmount: -300,
    })

    expect(split.savingsBarWidth).toBe(100)
    expect(split.expenseBarWidth).toBe(0)
  })

  it("cambia a modo montos cuando la proyeccion es degenerada", () => {
    const split = resolveProjectionSplit({
      isDegenerate: true,
      savingsRate: 0,
      expenseRate: 0,
      savingsAmount: -5_000,
      expenseAmount: 5_000,
    })

    expect(split.mode).toBe("amounts")
    expect(split.savingsBarWidth).toBe(0)
    expect(split.expenseBarWidth).toBe(0)
    expect(split.savingsAmount).toBe(-5_000)
    expect(split.expenseAmount).toBe(5_000)
  })

  it("resuelve cada fila de forma independiente: proyectado y a la fecha pueden diferir", () => {
    // Caso real a principio de mes: todavia no entro el sueldo, asi que lo real
    // es degenerado, pero la proyeccion ya tiene sentido.
    const projected = resolveProjectionSplit({
      isDegenerate: false,
      savingsRate: 30,
      expenseRate: 70,
      savingsAmount: 300,
      expenseAmount: 700,
    })
    const actual = resolveProjectionSplit({
      isDegenerate: true,
      savingsRate: 0,
      expenseRate: 0,
      savingsAmount: -900,
      expenseAmount: 900,
    })

    expect(projected.mode).toBe("ratio")
    expect(actual.mode).toBe("amounts")
  })
})

describe("buildProjectionConfigChips", () => {
  it("arma los tres chips para el modelo de extrapolacion", () => {
    const chips = buildProjectionConfigChips("prorated_current", true, true)

    expect(chips.map((chip) => chip.label)).toEqual([
      "EXTRAPOLACIÓN",
      "+TRANSF",
      "+PROGRAM",
    ])
  })

  it("marca la exclusion de transferencias y programados", () => {
    const chips = buildProjectionConfigChips("last_month", false, false)

    expect(chips.map((chip) => chip.label)).toEqual([
      "MES ANTERIOR",
      "SIN TRANSF",
      "SIN PROGRAM",
    ])
  })

  it("omite el chip de programados cuando no hay proyeccion", () => {
    const chips = buildProjectionConfigChips("actual_to_date", true, true)

    expect(chips.map((chip) => chip.label)).toEqual(["SIN PROYECCIÓN", "+TRANSF"])
    expect(chips.some((chip) => chip.key === "scheduled")).toBe(false)
  })

  it("devuelve claves estables para usar como React key", () => {
    const chips = buildProjectionConfigChips("prorated_current", true, true)

    expect(chips.map((chip) => chip.key)).toEqual(["model", "transfers", "scheduled"])
  })

  it("combina transferencias incluidas con programados excluidos", () => {
    const chips = buildProjectionConfigChips("prorated_current", true, false)

    expect(chips.map((chip) => chip.label)).toEqual([
      "EXTRAPOLACIÓN",
      "+TRANSF",
      "SIN PROGRAM",
    ])
  })

  it("combina transferencias excluidas con programados incluidos", () => {
    const chips = buildProjectionConfigChips("last_month", false, true)

    expect(chips.map((chip) => chip.label)).toEqual([
      "MES ANTERIOR",
      "SIN TRANSF",
      "+PROGRAM",
    ])
  })
})
