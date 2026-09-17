import { describe, expect, it } from "vitest"
import {
  buildSparklinePoints,
  isFlatSeries,
  SPARKLINE_VERTICAL_PADDING,
  SPARKLINE_VIEWBOX_WIDTH,
} from "@/lib/sparkline-geometry"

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
