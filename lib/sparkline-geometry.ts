/** Ancho interno del `viewBox`; el SVG se estira al ancho disponible. */
export const SPARKLINE_VIEWBOX_WIDTH = 100

/** Aire vertical para que los extremos no queden pegados al borde. */
export const SPARKLINE_VERTICAL_PADDING = 0.15

export interface SparklinePoint {
  x: number
  y: number
}

/**
 * Convierte una serie de valores en los puntos de la polilínea.
 *
 * El eje vertical del SVG crece hacia abajo, así que el valor más alto recibe
 * la `y` más chica. Una serie plana no tiene rango que escalar y se centra, en
 * lugar de quedar como un gráfico degenerado.
 */
export function buildSparklinePoints(values: number[], height: number): SparklinePoint[] {
  if (values.length === 0) return []

  const min = Math.min(...values)
  const max = Math.max(...values)
  const range = max - min
  const isFlat = !Number.isFinite(range) || range === 0

  const top = height * SPARKLINE_VERTICAL_PADDING
  const usable = height * (1 - SPARKLINE_VERTICAL_PADDING * 2)

  return values.map((value, index) => {
    const x =
      values.length === 1 ? 0 : (index / (values.length - 1)) * SPARKLINE_VIEWBOX_WIDTH
    const ratio = isFlat ? 0.5 : (value - min) / range
    return { x, y: top + (1 - ratio) * usable }
  })
}

/** `true` cuando la serie no varía y hay que dibujarla centrada. */
export function isFlatSeries(values: number[]): boolean {
  if (values.length === 0) return true
  const range = Math.max(...values) - Math.min(...values)
  return !Number.isFinite(range) || range === 0
}
