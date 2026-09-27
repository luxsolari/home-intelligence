import { afterEach, describe, expect, it, vi } from "vitest"
import {
  buildSparklinePoints,
  getAlertBadgeStyle,
  getSeverityBadgeStyle,
  getSubscriptionStatusStyle,
  getTransactionTypeBadgeStyle,
  isDynamicServerUsageError,
  isFlatSeries,
  isMissingAuthSessionError,
  logServerError,
  SPARKLINE_VERTICAL_PADDING,
  SPARKLINE_VIEWBOX_WIDTH,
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

afterEach(() => {
  vi.restoreAllMocks()
})

describe("isMissingAuthSessionError", () => {
  it("reconoce la visita sin sesión", () => {
    // Lo que devuelve Supabase cuando entra alguien sin autenticar.
    expect(isMissingAuthSessionError({ name: "AuthSessionMissingError", status: 400 })).toBe(true)
  })

  it("reconoce la cookie de sesión vencida", () => {
    expect(isMissingAuthSessionError({ code: "refresh_token_not_found", status: 400 })).toBe(true)
  })

  it("no reconoce fallas reales de autenticación", () => {
    // Un límite de tasa sí es señal: hay que seguir viéndolo.
    expect(isMissingAuthSessionError({ code: "over_request_rate_limit", status: 429 })).toBe(false)
    expect(isMissingAuthSessionError({ name: "AuthApiError", code: "invalid_credentials" })).toBe(false)
  })

  it("tolera valores que no son objetos", () => {
    expect(isMissingAuthSessionError(null)).toBe(false)
    expect(isMissingAuthSessionError(undefined)).toBe(false)
    expect(isMissingAuthSessionError("boom")).toBe(false)
  })
})

describe("logServerError", () => {
  it("calla la visita anónima y la cookie vencida", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logServerError("ctx", { name: "AuthSessionMissingError" })
    logServerError("ctx", { code: "refresh_token_not_found" })
    expect(spy).not.toHaveBeenCalled()
  })

  it("sigue callando el uso dinámico del servidor", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logServerError("ctx", { digest: "DYNAMIC_SERVER_USAGE" })
    expect(spy).not.toHaveBeenCalled()
    expect(isDynamicServerUsageError({ digest: "DYNAMIC_SERVER_USAGE" })).toBe(true)
  })

  it("registra cualquier otro error", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const error = new Error("algo se rompió")
    logServerError("ctx", error)
    expect(spy).toHaveBeenCalledWith("ctx", error)
  })
})

const HEIGHT = 40

describe("buildSparklinePoints", () => {
  it("reparte los puntos a lo ancho completo del viewBox", () => {
    const points = buildSparklinePoints([1, 2, 3], HEIGHT)
    expect(points[0].x).toBe(0)
    expect(points[points.length - 1].x).toBe(SPARKLINE_VIEWBOX_WIDTH)
  })

  it("pone el valor más alto arriba, porque el eje del SVG crece hacia abajo", () => {
    const [first, second] = buildSparklinePoints([10, 20], HEIGHT)
    expect(second.y).toBeLessThan(first.y)
  })

  it("deja aire arriba y abajo en lugar de tocar el borde", () => {
    const ys = buildSparklinePoints([0, 100], HEIGHT).map((p) => p.y)
    expect(Math.min(...ys)).toBeCloseTo(HEIGHT * SPARKLINE_VERTICAL_PADDING, 5)
    expect(Math.max(...ys)).toBeCloseTo(HEIGHT * (1 - SPARKLINE_VERTICAL_PADDING), 5)
  })

  it("centra una serie plana en vez de dejarla degenerada", () => {
    for (const point of buildSparklinePoints([7, 7, 7], HEIGHT)) {
      expect(point.y).toBeCloseTo(HEIGHT / 2, 5)
    }
  })

  it("mantiene la proporción de los valores intermedios", () => {
    const [low, mid, high] = buildSparklinePoints([0, 10, 20], HEIGHT)
    expect(mid.y).toBeCloseTo((low.y + high.y) / 2, 5)
  })

  it("tolera valores negativos", () => {
    const [first, mid, last] = buildSparklinePoints([-10, 0, 10], HEIGHT)
    expect(first.y).toBeGreaterThan(last.y)
    expect(mid.y).toBeCloseTo(HEIGHT / 2, 5)
  })

  it("coloca un único punto al inicio, sin dividir por cero", () => {
    const points = buildSparklinePoints([5], HEIGHT)
    expect(points).toHaveLength(1)
    expect(points[0].x).toBe(0)
    expect(Number.isFinite(points[0].y)).toBe(true)
  })

  it("devuelve una lista vacía sin valores", () => {
    expect(buildSparklinePoints([], HEIGHT)).toEqual([])
  })

  it("conserva el orden relativo sin importar el alto", () => {
    const small = buildSparklinePoints([1, 5, 3], 24)
    const large = buildSparklinePoints([1, 5, 3], 80)
    expect(small[1].y < small[0].y).toBe(large[1].y < large[0].y)
    expect(small[2].y < small[0].y).toBe(large[2].y < large[0].y)
  })
})

describe("isFlatSeries", () => {
  it("reconoce una serie sin variación", () => {
    expect(isFlatSeries([3, 3, 3])).toBe(true)
    expect(isFlatSeries([3])).toBe(true)
  })

  it("reconoce una serie con rango real", () => {
    expect(isFlatSeries([3, 4])).toBe(false)
  })

  it("trata la serie vacía como plana", () => {
    expect(isFlatSeries([])).toBe(true)
  })
})
