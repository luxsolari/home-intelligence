import { describe, expect, it } from "vitest"
import {
  getAccountTypeBadgeStyle,
  getAlertBadgeStyle,
  getSeverityBadgeStyle,
  getSubscriptionStatusStyle,
  getTransactionTypeBadgeStyle,
} from "@/lib/utils"

describe("getTransactionTypeBadgeStyle", () => {
  it.each([
    ["income", "border-income bg-income text-income-foreground"],
    ["expense", "border-expense bg-expense text-expense-foreground"],
    ["transfer", "border-transfer bg-transfer text-transfer-foreground"],
  ])("keeps %s badges solid in both themes", (type, expected) => {
    expect(getTransactionTypeBadgeStyle(type)).toBe(expected)
    expect(expected).not.toContain("dark:bg-")
  })
})

describe("getSeverityBadgeStyle", () => {
  it("no usa ningún color crudo de la paleta de Tailwind", () => {
    for (const level of ["neutral", "success", "warning", "danger"] as const) {
      expect(getSeverityBadgeStyle(level)).not.toMatch(
        /-(red|green|blue|sky|emerald|amber|yellow|orange|purple|pink|indigo|teal|cyan|violet|slate)-\d/,
      )
    }
  })

  it("distingue la advertencia por trazo y no por color", () => {
    // El rojo queda para lo destructivo; la advertencia se lee por el guionado.
    expect(getSeverityBadgeStyle("warning")).toContain("border-dashed")
    expect(getSeverityBadgeStyle("warning")).not.toContain("destructive")
  })

  it("reserva el relleno destructivo para el peligro", () => {
    expect(getSeverityBadgeStyle("danger")).toContain("bg-destructive")
    expect(getSeverityBadgeStyle("success")).not.toContain("destructive")
  })
})

describe("getAccountTypeBadgeStyle", () => {
  it("trata el tipo de cuenta como taxonomía y no lo colorea", () => {
    // La etiqueta ya dice "Cuenta Bancaria" o "Efectivo".
    for (const type of ["cash", "bank", "digital_wallet", "credit_card", "savings"]) {
      expect(getAccountTypeBadgeStyle(type)).not.toMatch(/-(red|green|blue|sky)-\d/)
    }
  })

  it("mantiene el tratamiento apagado de las cuentas heredadas", () => {
    expect(getAccountTypeBadgeStyle("legacy")).toContain("text-muted-foreground")
  })
})

describe("getSubscriptionStatusStyle", () => {
  it("marca la prueba como advertencia, porque pasa a cobrarse", () => {
    expect(getSubscriptionStatusStyle("en_prueba")).toBe(getSeverityBadgeStyle("warning"))
  })

  it("deja neutros los estados que sólo describen la suscripción", () => {
    for (const status of ["gratis", "exploracion", "cancelado_pagado"]) {
      expect(getSubscriptionStatusStyle(status)).toBe(getSeverityBadgeStyle("neutral"))
    }
  })

  it("conserva la lectura de activo e inactivo", () => {
    expect(getSubscriptionStatusStyle("activo")).toBe(getSeverityBadgeStyle("success"))
    expect(getSubscriptionStatusStyle("inactivo")).toBe(getSeverityBadgeStyle("danger"))
  })
})

describe("getAlertBadgeStyle", () => {
  it("no trata la información como una severidad", () => {
    expect(getAlertBadgeStyle("info")).toBe(getSeverityBadgeStyle("neutral"))
  })
})
