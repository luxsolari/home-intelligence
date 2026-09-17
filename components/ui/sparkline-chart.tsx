import {
  buildSparklinePoints,
  isFlatSeries,
  SPARKLINE_VIEWBOX_WIDTH,
} from "@/lib/sparkline-geometry"

interface SparklineChartProps {
  data: Array<{ value: number; date?: string }>
  /** Trazo del sparkline. Por defecto hereda el color de texto del contenedor. */
  color?: string
  height?: number
  /** Mantiene visible una serie plana en lugar de dejarla degenerada. */
  emphasizeVariation?: boolean
  /** Descripción para lectores de pantalla. Sin esto se arma una a partir de los datos. */
  label?: string
}

function formatValue(value: number): string {
  return new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 }).format(value)
}

/** Resumen en texto de la serie, para quien no puede ver el trazo. */
function describeSeries(values: number[]): string {
  const first = values[0]
  const last = values[values.length - 1]
  const min = Math.min(...values)
  const max = Math.max(...values)

  if (first === last) {
    return `Serie de ${values.length} valores, sin variación, en ${formatValue(last)}.`
  }

  const direction = last > first ? "en alza" : "en baja"
  const change = first !== 0 ? ((last - first) / Math.abs(first)) * 100 : 0
  const changeText = first !== 0 ? `, ${change >= 0 ? "+" : ""}${change.toFixed(2)}%` : ""

  return (
    `Serie de ${values.length} valores ${direction}${changeText}. ` +
    `Desde ${formatValue(first)} hasta ${formatValue(last)}, ` +
    `entre ${formatValue(min)} y ${formatValue(max)}.`
  )
}

/**
 * Sparkline dibujado a mano.
 *
 * Es una polilínea sin ejes, sin interacción y sin leyenda, así que no justifica
 * una librería de gráficos: el contrato reserva ésas para lo que sí necesita
 * escalas o interacción. Hacerlo acá además permite darle un nombre y un resumen
 * en texto, cosa que la salida de Recharts no ofrecía.
 *
 * Los segmentos son rectos a propósito: suavizar la curva inventaría valores
 * entre dos mediciones reales.
 */
export function SparklineChart({
  data,
  color = "currentColor",
  height = 40,
  emphasizeVariation = false,
  label,
}: SparklineChartProps) {
  const values = (data ?? []).map((point) => point.value).filter(Number.isFinite)

  if (values.length === 0) {
    return (
      <div className="flex h-10 items-center justify-center text-[10px] text-muted-foreground">
        Sin datos
      </div>
    )
  }

  const isFlat = isFlatSeries(values)
  const points = buildSparklinePoints(values, height).map(
    (point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`,
  )

  // Con un solo punto no hay segmento que trazar; se estira para que se vea.
  const linePoints =
    points.length === 1
      ? [points[0], `${SPARKLINE_VIEWBOX_WIDTH},${points[0].split(",")[1]}`]
      : points

  return (
    <svg
      viewBox={`0 0 ${SPARKLINE_VIEWBOX_WIDTH} ${height}`}
      preserveAspectRatio="none"
      width="100%"
      height={height}
      role="img"
      aria-label={label ?? describeSeries(values)}
      className="block overflow-visible"
    >
      <polyline
        points={linePoints.join(" ")}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="square"
        strokeLinejoin="miter"
        vectorEffect="non-scaling-stroke"
        // `emphasizeVariation` sólo cambia el trato de la serie plana; con
        // rango real el mapeo min–max ya ocupa todo el alto disponible.
        opacity={isFlat && !emphasizeVariation ? 0.6 : 1}
      />
    </svg>
  )
}
