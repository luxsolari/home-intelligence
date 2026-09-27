import type { AssetType } from "@/lib/types"
import type { RateKey } from "@/features/investments/valuation-utils"

export { rateValue, toArs, toUsd, pnl } from "@/features/investments/valuation-utils"
export type { RateKey } from "@/features/investments/valuation-utils"

// Etiquetas y estilos compartidos por el módulo de inversiones.

export const ASSET_TYPE_LABELS: Record<AssetType, string> = {
  crypto: "Cripto",
  stock: "Acción",
  cedear: "CEDEAR",
  bond: "Bono",
  fci: "FCI",
  real_estate: "Inmueble",
  hard_asset: "Activo físico",
}

export const ASSET_TYPE_ORDER: AssetType[] = [
  "crypto",
  "stock",
  "cedear",
  "fci",
  "bond",
  "real_estate",
  "hard_asset",
]

// El tipo de activo es taxonomía, no severidad: la etiqueta ya dice "Cripto" o
// "CEDEAR", así que los siete tonos no aportaban lectura y competían con la
// paleta. Se mantienen como mapa por si un tipo llega a necesitar tratamiento
// propio, pero hoy todos comparten el badge neutro.
const NEUTRAL_BADGE =
  "border-border/80 bg-muted/45 text-foreground dark:bg-transparent dark:border-border"

export const ASSET_TYPE_BADGE: Record<AssetType, string> = {
  crypto: NEUTRAL_BADGE,
  stock: NEUTRAL_BADGE,
  cedear: NEUTRAL_BADGE,
  bond: NEUTRAL_BADGE,
  fci: NEUTRAL_BADGE,
  real_estate: NEUTRAL_BADGE,
  hard_asset: NEUTRAL_BADGE,
}

/** Tipos con cantidad × precio (vs. valor declarado). Definición única en lib/asset-valuation-utils. */
export { QUANTITY_ASSET_TYPES } from "@/features/investments/valuation-utils"

export const RATE_LABELS: Record<RateKey, string> = {
  crypto: "Cripto",
  oficial: "Oficial",
  mep: "MEP",
}

export function fmtUsd(n: number): string {
  return `US$${Number(n).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function fmtArs(n: number): string {
  return `$${Number(n).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

export function fmtByCurrency(currency: "ARS" | "USD", amount: number): string {
  return currency === "ARS" ? fmtArs(amount) : fmtUsd(amount)
}

export function fmtSignedUsd(n: number): string {
  const sign = n >= 0 ? "+" : "-"
  return `${sign}US$${Math.abs(n).toLocaleString("es-AR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** Clase de color para una cifra de P&L. */
export function pnlColor(n: number): string {
  if (n > 0) return "text-income"
  if (n < 0) return "text-destructive"
  return "text-muted-foreground"
}

/** Fecha local de hoy en formato YYYY-MM-DD (sin parseo de strings de fecha). */
export function todayDateOnly(): string {
  // date-contract-allow: only client components call this; use the viewer's local date.
  return new Date().toLocaleDateString("en-CA")
}
