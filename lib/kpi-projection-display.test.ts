import { describe, expect, it } from "vitest"
import { buildProjectionConfigChips, resolveProjectionSplit } from "./kpi-projection-display"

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
