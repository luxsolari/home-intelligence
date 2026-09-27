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
  it("does not use raw Tailwind palette colors", () => {
    for (const level of ["neutral", "success", "warning", "danger"] as const) {
      expect(getSeverityBadgeStyle(level)).not.toMatch(
        /-(red|green|blue|sky|emerald|amber|yellow|orange|purple|pink|indigo|teal|cyan|violet|slate)-\d/,
      )
    }
  })

  it("distinguishes warnings by border pattern rather than color", () => {
    // Red is reserved for destructive states; the border pattern carries warning.
    expect(getSeverityBadgeStyle("warning")).toContain("border-dashed")
    expect(getSeverityBadgeStyle("warning")).not.toContain("destructive")
  })

  it("reserves destructive fill for danger", () => {
    expect(getSeverityBadgeStyle("danger")).toContain("bg-destructive")
    expect(getSeverityBadgeStyle("success")).not.toContain("destructive")
  })
})

describe("getSubscriptionStatusStyle", () => {
  it("marks a trial as a warning because billing will begin", () => {
    expect(getSubscriptionStatusStyle("en_prueba")).toBe(getSeverityBadgeStyle("warning"))
  })

  it("keeps descriptive subscription states neutral", () => {
    for (const status of ["gratis", "exploracion", "cancelado_pagado"]) {
      expect(getSubscriptionStatusStyle(status)).toBe(getSeverityBadgeStyle("neutral"))
    }
  })

  it("keeps active and inactive states legible", () => {
    expect(getSubscriptionStatusStyle("activo")).toBe(getSeverityBadgeStyle("success"))
    expect(getSubscriptionStatusStyle("inactivo")).toBe(getSeverityBadgeStyle("danger"))
  })
})

describe("getAlertBadgeStyle", () => {
  it("does not treat information as a severity", () => {
    expect(getAlertBadgeStyle("info")).toBe(getSeverityBadgeStyle("neutral"))
  })
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe("isMissingAuthSessionError", () => {
  it("recognizes an anonymous visit", () => {
    // Supabase's response for an anonymous visitor.
    expect(isMissingAuthSessionError({ name: "AuthSessionMissingError", status: 400 })).toBe(true)
  })

  it("recognizes an expired session cookie", () => {
    expect(isMissingAuthSessionError({ code: "refresh_token_not_found", status: 400 })).toBe(true)
  })

  it("does not suppress real authentication failures", () => {
    // A rate limit is a real error and must remain visible.
    expect(isMissingAuthSessionError({ code: "over_request_rate_limit", status: 429 })).toBe(false)
    expect(isMissingAuthSessionError({ name: "AuthApiError", code: "invalid_credentials" })).toBe(false)
  })

  it("tolerates non-object values", () => {
    expect(isMissingAuthSessionError(null)).toBe(false)
    expect(isMissingAuthSessionError(undefined)).toBe(false)
    expect(isMissingAuthSessionError("boom")).toBe(false)
  })
})

describe("logServerError", () => {
  it("suppresses anonymous visits and expired cookies", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logServerError("ctx", { name: "AuthSessionMissingError" })
    logServerError("ctx", { code: "refresh_token_not_found" })
    expect(spy).not.toHaveBeenCalled()
  })

  it("still suppresses dynamic server usage errors", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    logServerError("ctx", { digest: "DYNAMIC_SERVER_USAGE" })
    expect(spy).not.toHaveBeenCalled()
    expect(isDynamicServerUsageError({ digest: "DYNAMIC_SERVER_USAGE" })).toBe(true)
  })

  it("logs other errors", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {})
    const error = new Error("algo se rompió")
    logServerError("ctx", error)
    expect(spy).toHaveBeenCalledWith("ctx", error)
  })
})

const HEIGHT = 40

describe("buildSparklinePoints", () => {
  it("spreads points across the full viewBox width", () => {
    const points = buildSparklinePoints([1, 2, 3], HEIGHT)
    expect(points[0].x).toBe(0)
    expect(points[points.length - 1].x).toBe(SPARKLINE_VIEWBOX_WIDTH)
  })

  it("places the highest value at the top of the downward SVG axis", () => {
    const [first, second] = buildSparklinePoints([10, 20], HEIGHT)
    expect(second.y).toBeLessThan(first.y)
  })

  it("keeps vertical space above and below the line", () => {
    const ys = buildSparklinePoints([0, 100], HEIGHT).map((p) => p.y)
    expect(Math.min(...ys)).toBeCloseTo(HEIGHT * SPARKLINE_VERTICAL_PADDING, 5)
    expect(Math.max(...ys)).toBeCloseTo(HEIGHT * (1 - SPARKLINE_VERTICAL_PADDING), 5)
  })

  it("centers a flat series", () => {
    for (const point of buildSparklinePoints([7, 7, 7], HEIGHT)) {
      expect(point.y).toBeCloseTo(HEIGHT / 2, 5)
    }
  })

  it("preserves proportions between intermediate values", () => {
    const [low, mid, high] = buildSparklinePoints([0, 10, 20], HEIGHT)
    expect(mid.y).toBeCloseTo((low.y + high.y) / 2, 5)
  })

  it("handles negative values", () => {
    const [first, mid, last] = buildSparklinePoints([-10, 0, 10], HEIGHT)
    expect(first.y).toBeGreaterThan(last.y)
    expect(mid.y).toBeCloseTo(HEIGHT / 2, 5)
  })

  it("places a single point at the start without dividing by zero", () => {
    const points = buildSparklinePoints([5], HEIGHT)
    expect(points).toHaveLength(1)
    expect(points[0].x).toBe(0)
    expect(Number.isFinite(points[0].y)).toBe(true)
  })

  it("returns an empty list without values", () => {
    expect(buildSparklinePoints([], HEIGHT)).toEqual([])
  })

  it("preserves relative order regardless of height", () => {
    const small = buildSparklinePoints([1, 5, 3], 24)
    const large = buildSparklinePoints([1, 5, 3], 80)
    expect(small[1].y < small[0].y).toBe(large[1].y < large[0].y)
    expect(small[2].y < small[0].y).toBe(large[2].y < large[0].y)
  })
})

describe("isFlatSeries", () => {
  it("recognizes a flat series", () => {
    expect(isFlatSeries([3, 3, 3])).toBe(true)
    expect(isFlatSeries([3])).toBe(true)
  })

  it("recognizes a series with a real range", () => {
    expect(isFlatSeries([3, 4])).toBe(false)
  })

  it("treats an empty series as flat", () => {
    expect(isFlatSeries([])).toBe(true)
  })
})
